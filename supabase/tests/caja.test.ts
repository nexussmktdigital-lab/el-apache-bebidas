import { afterAll, describe, it, expect } from 'vitest'
import type { Client } from 'pg'
import { como, cambiarUsuario, conectar, debeFallar, USUARIOS } from './_db'

async function preparar(c: Client, nombre = 'Coca caja') {
  const cat = (await c.query(`insert into public.categorias (nombre) values ($1) returning id`, [`Caja ${nombre}`])).rows[0].id
  const prod = (await c.query(`select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ categoria_id: cat, nombre, costo_actual: 10000, margen_pct: 50 })])).rows[0].id as string
  await c.query(`select public.cargar_stock_inicial($1, 50, null, null)`, [prod])
  const cliente = (await c.query(`insert into public.clientes (nombre) values ($1) returning id`, [`Kiosco ${nombre}`])).rows[0].id as string
  const gastoCat = (await c.query(`select id from public.gasto_categorias limit 1`)).rows[0].id as string
  return { prod, cliente, gastoCat }
}
/** Cada unidad vale 15.000. */
async function vender(c: Client, producto: string, forma: string, cliente: string | null = null, cantidad = 1) {
  return (await c.query(`select public.confirmar_venta($1::jsonb) as id`, [JSON.stringify({ cliente_id: cliente, forma_pago: forma, items: [{ producto_id: producto, cantidad }] })])).rows[0].id as string
}
const abrir = async (c: Client, inicial = 20000) => (await c.query(`select public.abrir_caja($1) as id`, [inicial])).rows[0].id as string
const cerrar = async (c: Client, id: string, contado: number, nota = '') => Number((await c.query(`select public.cerrar_caja($1, $2, $3) as d`, [id, contado, nota])).rows[0].d)
const NUMEROS = `efectivo_inicial::int, esperado::int, ventas::int, devoluciones::int, cobros::int, gastos::int, entradas::int, salidas::int, ventas_transferencia::int, cobros_transferencia::int, ventas_cuenta_corriente::int, efectivo_contado::int, diferencia::int, nota_cierre`
const caja = async (c: Client, id: string) => (await c.query(`select ${NUMEROS} from public.v_cajas where id = $1`, [id])).rows[0]
const gastar = async (c: Client, cat: string, monto: number, medio = 'efectivo', dias = 0) =>
  (await c.query(`insert into public.gastos (fecha, monto, categoria_id, medio_pago, pagado_a) values (public.hoy_ar() - $4::int, $1, $2, $3, 'YPF') returning id`, [monto, cat, medio, dias])).rows[0].id as string
const anularGasto = (c: Client, id: string) => c.query(`update public.gastos set anulado = true, anulado_motivo = 'mal cargado' where id = $1`, [id])
const anular = (c: Client, id: string) => c.query(`select public.anular_venta($1, 'prueba')`, [id])
const corregir = (c: Client, id: string, forma: string, cliente: string | null = null) => c.query(`select public.corregir_forma_pago($1, $2, 'prueba', $3)`, [id, forma, cliente])

describe('caja diaria', () => {
  it('suma ventas, cobros, gastos y movimientos, y separa lo que no es efectivo', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente, gastoCat } = await preparar(c)
      const id = await abrir(c)
      await vender(c, prod, 'efectivo', null, 2)
      await vender(c, prod, 'transferencia')
      await vender(c, prod, 'cuenta_corriente', cliente, 3)
      await c.query(`select public.registrar_pago($1, 10000, 'efectivo')`, [cliente])
      await c.query(`select public.registrar_pago($1, 4000, 'transferencia')`, [cliente])
      await gastar(c, gastoCat, 7000)
      await gastar(c, gastoCat, 9000, 'transferencia')
      await c.query(`select public.movimiento_caja('entrada', 5000, 'cambio')`)
      await c.query(`select public.movimiento_caja('salida', 12000, 'retiro de lorenzo')`)
      expect(await caja(c, id)).toMatchObject({
        efectivo_inicial: 20000, ventas: 30000, devoluciones: 0, cobros: 10000, gastos: -7000, entradas: 5000, salidas: -12000, esperado: 46000,
        ventas_transferencia: 15000, cobros_transferencia: 4000, ventas_cuenta_corriente: 45000,
      })
      const m = (await c.query(`select motivo, usuario from public.v_caja_movimientos where caja_id = $1 and origen = 'salida'`, [id])).rows[0]
      expect(m.motivo).toBe('RETIRO DE LORENZO')
      expect(m.usuario).toBeTruthy()
    })
  })

  it('anular o corregir una venta de la misma caja acomoda el efectivo, en cualquier orden', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await abrir(c, 0)
      const a = await vender(c, prod, 'efectivo')
      await anular(c, a)
      expect(await caja(c, id)).toMatchObject({ ventas: 15000, devoluciones: -15000, esperado: 0 })
      const b = await vender(c, prod, 'efectivo', cliente)
      await corregir(c, b, 'cuenta_corriente')
      expect(await caja(c, id)).toMatchObject({ esperado: 0, ventas_cuenta_corriente: 15000 })
      await corregir(c, b, 'transferencia')
      expect(await caja(c, id)).toMatchObject({ esperado: 0, ventas_cuenta_corriente: 0, ventas_transferencia: 15000 })
      await corregir(c, b, 'efectivo')
      expect(await caja(c, id)).toMatchObject({ esperado: 15000, ventas_transferencia: 0 })
      await anular(c, b)
      expect(await caja(c, id)).toMatchObject({ esperado: 0, ventas_transferencia: 0, ventas_cuenta_corriente: 0 })
    })
  })

  it('cierre: guarda la diferencia, exige nota si no da cero y la caja no se toca más', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c)
      await vender(c, prod, 'efectivo')
      await debeFallar(c, 'escribí una nota', `select public.cerrar_caja($1, 34000, '')`, [id])
      await debeFallar(c, 'cuánto efectivo', `select public.cerrar_caja($1, null, '')`, [id])
      expect(await cerrar(c, id, 34000, 'faltó un vuelto')).toBe(-1000)
      await debeFallar(c, 'ya está cerrada', `select public.cerrar_caja($1, 35000, '')`, [id])
      await debeFallar(c, 'ninguna caja abierta', `select public.movimiento_caja('entrada', 100, 'x')`)
      await vender(c, prod, 'efectivo')
      expect(await caja(c, id)).toMatchObject({ esperado: 35000, efectivo_contado: 34000, diferencia: -1000, nota_cierre: 'FALTÓ UN VUELTO', ventas: 15000 })
      const otra = await abrir(c, 34000)
      expect(await cerrar(c, otra, 34000)).toBe(0)
      await cambiarUsuario(c, 'servidor')
      await debeFallar(c, 'cerrada no se modifica', `update public.cajas set nota_cierre = 'otra' where id = $1`, [id])
      await debeFallar(c, 'no se modifican', `update public.caja_movimientos set importe = 1`)
      await debeFallar(c, 'no se modifican', `delete from public.caja_movimientos`)
    })
  })

  it('una sola abierta a la vez y datos válidos', async () => {
    await como('lorenzo', async (c) => {
      await debeFallar(c, 'con cuánto efectivo', `select public.abrir_caja(-1)`)
      await debeFallar(c, 'con cuánto efectivo', `select public.abrir_caja(null)`)
      await abrir(c, 0)
      await debeFallar(c, 'ya hay una caja abierta', `select public.abrir_caja(100)`)
      await debeFallar(c, 'entra o sale', `select public.movimiento_caja('gasto', 100, 'x')`)
      await debeFallar(c, 'mayor a cero', `select public.movimiento_caja('salida', 0, 'x')`)
      await debeFallar(c, 'motivo', `select public.movimiento_caja('salida', 100, '  ')`)
    })
  })

  it('sin caja abierta se vende igual y la próxima apertura lo tiene en cuenta', async () => {
    await como('lorena', async (c) => {
      const { prod, gastoCat } = await preparar(c)
      const id = await abrir(c, 10000)
      await cerrar(c, id, 10000)
      const v = await vender(c, prod, 'efectivo', null, 2)
      await vender(c, prod, 'transferencia')
      await gastar(c, gastoCat, 3000)
      const apertura = async () => (await c.query(`select efectivo_contado::int, sin_caja::int from public.v_caja_apertura`)).rows[0]
      expect(await apertura()).toEqual({ efectivo_contado: 10000, sin_caja: 27000 })
      await corregir(c, v, 'transferencia')
      expect(await apertura()).toEqual({ efectivo_contado: 10000, sin_caja: -3000 })
    })
  })

  it('ventas y gastos de otra caja: solo la devolución de efectivo mueve la de hoy', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente, gastoCat } = await preparar(c)
      const anterior = await abrir(c, 0)
      const a = await vender(c, prod, 'efectivo')
      const b = await vender(c, prod, 'efectivo', cliente)
      const t = await vender(c, prod, 'transferencia')
      const g = await gastar(c, gastoCat, 5000)
      await cerrar(c, anterior, 25000)
      const id = await abrir(c, 25000)
      await corregir(c, b, 'cuenta_corriente')
      await anular(c, t)
      await anularGasto(c, g)
      await gastar(c, gastoCat, 4000, 'efectivo', 3)
      expect(await caja(c, id)).toMatchObject({ esperado: 25000, gastos: 0, ventas_transferencia: 0, ventas_cuenta_corriente: 0 })
      await anular(c, a)
      expect(await caja(c, id)).toMatchObject({ esperado: 10000, devoluciones: -15000, ventas: 0 })
      const g2 = await gastar(c, gastoCat, 6000)
      expect(await caja(c, id)).toMatchObject({ gastos: -6000 })
      await anularGasto(c, g2)
      expect(await caja(c, id)).toMatchObject({ gastos: 0, esperado: 10000 })
      expect(await caja(c, anterior)).toMatchObject({ esperado: 25000, diferencia: 0 })
    })
  })

  it('Ventas y cobros ve solo la caja abierta, sin detalle de gastos, y no la maneja', async () => {
    await como('lorena', async (c) => {
      const { prod, gastoCat } = await preparar(c)
      const vieja = await abrir(c, 1000)
      await cerrar(c, vieja, 500, 'falta')
      await vender(c, prod, 'efectivo')
      await cambiarUsuario(c, 'thiago')
      expect((await c.query(`select * from public.v_cajas`)).rowCount).toBe(0)
      expect((await c.query(`select * from public.v_caja_movimientos`)).rowCount).toBe(0)
      expect((await c.query(`select * from public.v_caja_apertura`)).rowCount).toBe(0)
      await debeFallar(c, 'no tenés permiso', `select public.abrir_caja(0)`)

      await cambiarUsuario(c, 'lorena')
      const id = await abrir(c, 0)
      await gastar(c, gastoCat, 2000)
      await cambiarUsuario(c, 'thiago')
      await vender(c, prod, 'efectivo')
      expect((await c.query(`select id, esperado::int from public.v_cajas`)).rows).toEqual([{ id, esperado: 13000 }])
      const g = (await c.query(`select importe::int, gasto_categoria, gasto_pagado_a from public.v_caja_movimientos where origen = 'gasto'`)).rows
      expect(g).toEqual([{ importe: -2000, gasto_categoria: null, gasto_pagado_a: null }])
      await debeFallar(c, 'no tenés permiso', `select public.cerrar_caja($1, 13000, '')`, [id])
      await debeFallar(c, 'no tenés permiso', `select public.movimiento_caja('entrada', 100, 'x')`)
      await debeFallar(c, 'permission denied', `insert into public.caja_movimientos (caja_id, origen, medio, importe) values ($1, 'venta', 'efectivo', 1)`, [id])
      await debeFallar(c, 'permission denied', `update public.cajas set efectivo_inicial = 1`)
      await debeFallar(c, 'permission denied', `select public.caja_tomar(public.mi_sucursal())`)
    })
    await como('anon', (c) => debeFallar(c, 'permission denied', `select * from public.v_cajas`))
    await como('inactivo', async (c) => {
      expect((await c.query(`select * from public.v_cajas`)).rowCount).toBe(0)
      await debeFallar(c, 'no tenés permiso', `select public.abrir_caja(0)`)
    })
  })
})

describe('rol Ventas, caja y gastos', () => {
  it('abre y cierra la caja, y al volver a abrir se le propone lo contado', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      await cambiarUsuario(c, 'patricia')
      const id = await abrir(c, 1000)
      await vender(c, prod, 'efectivo')
      await debeFallar(c, 'escribí una nota', `select public.cerrar_caja($1, 15000, '')`, [id])
      expect(await cerrar(c, id, 15000, 'faltó cambio')).toBe(-1000)
      expect((await c.query(`select * from public.v_cajas`)).rowCount).toBe(0) // las cerradas no
      await vender(c, prod, 'efectivo')
      const a = (await c.query(`select efectivo_contado::int, sin_caja::int from public.v_caja_apertura`)).rows
      expect(a).toEqual([{ efectivo_contado: 15000, sin_caja: 15000 }])
      const otra = await abrir(c, 30000)
      expect((await c.query(`select abierta_por_nombre from public.v_cajas where id = $1`, [otra])).rows[0].abierta_por_nombre).toBe('PATRICIA')
    })
  })

  it('carga gastos en su sucursal, ve los suyos y no los anula', async () => {
    await como('lorena', async (c) => {
      const { gastoCat } = await preparar(c)
      const id = await abrir(c, 20000)
      const ajeno = await gastar(c, gastoCat, 2000)
      await cambiarUsuario(c, 'patricia')
      expect((await c.query(`select * from public.gasto_categorias`)).rowCount).toBeGreaterThan(0)
      const mio = await gastar(c, gastoCat, 3000)
      expect((await c.query(`select id, usuario, sucursal from public.v_gastos`)).rows).toEqual([{ id: mio, usuario: 'PATRICIA', sucursal: 'Alta Córdoba' }])
      expect((await caja(c, id)).esperado).toBe(15000)
      for (const g of [mio, ajeno]) expect((await anularGasto(c, g)).rowCount).toBe(0)
      await debeFallar(c, 'otra sucursal', `insert into public.gastos (monto, categoria_id, sucursal_id) values (1, $1, '11ce0000-0000-4000-8000-000000000002')`, [gastoCat])
      await debeFallar(c, 'row-level security', `insert into public.gasto_categorias (nombre) values ('x')`)
    })
  })

  it('nada más que eso: ni movimientos a mano, ni costos, ni anular, ni la caja de Liceo', async () => {
    await como('encargada', async (c) => {
      const liceo = await abrir(c, 0)
      await cambiarUsuario(c, 'lorena')
      const { prod } = await preparar(c)
      await abrir(c, 0)
      const venta = await vender(c, prod, 'efectivo')
      await cambiarUsuario(c, 'patricia')
      await debeFallar(c, 'otra sucursal', `select public.cerrar_caja($1, 0, '')`, [liceo])
      await debeFallar(c, 'no tenés permiso', `select public.movimiento_caja('salida', 100, 'x')`)
      await debeFallar(c, 'permiso', `select public.anular_venta($1, 'x')`, [venta])
      expect((await c.query(`select * from public.producto_costos`)).rowCount).toBe(0)
      expect((await c.query(`select * from public.compras`)).rowCount).toBe(0)
      expect((await c.query(`select public.ve_costos() as v`)).rows[0].v).toBe(false)
    })
  })

  it('las vendedoras siguen sin manejar la caja ni los gastos', async () => {
    await como('cami', async (c) => {
      await debeFallar(c, 'no tenés permiso', `select public.abrir_caja(0)`)
      await debeFallar(c, 'row-level security', `insert into public.gastos (monto) values (1)`)
      expect((await c.query(`select * from public.gasto_categorias`)).rowCount).toBe(0)
      expect((await c.query(`select * from public.v_caja_apertura`)).rowCount).toBe(0)
    })
  })
})

describe('cierre con una venta en curso', () => {
  // Con dos conexiones y datos guardados de verdad: la caja queda cerrada al terminar.
  const conexiones: Client[] = []
  afterAll(async () => {
    for (const c of conexiones) {
      await c.query('rollback').catch(() => {})
      await c.end()
    }
  })
  async function entrar(c: Client) {
    await c.query('begin')
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: USUARIOS.lorena, role: 'authenticated' })])
    await c.query('set local role authenticated')
  }

  it('el cierre espera a la venta que se está confirmando y la cuenta', async () => {
    const a = await conectar()
    const b = await conectar()
    conexiones.push(a, b)
    await entrar(a)
    const { prod } = await preparar(a, 'Coca simultánea')
    const id = await abrir(a, 0)
    await a.query('commit')

    await entrar(a)
    await vender(a, prod, 'efectivo')
    await entrar(b)
    let termino = false
    const cierre = cerrar(b, id, 15000).finally(() => { termino = true })
    await new Promise((r) => setTimeout(r, 300))
    expect(termino).toBe(false)
    await a.query('commit')
    expect(await cierre).toBe(0)
    await b.query('commit')
  })
})

describe('corregir el pago desde la caja', () => {
  it('Ventas, caja y gastos corrige una venta del día y su caja acompaña', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c, 'Coca corrige caja')
      await cambiarUsuario(c, 'patricia')
      const id = await abrir(c, 0)
      const v = await vender(c, prod, 'efectivo', cliente)
      expect(await caja(c, id)).toMatchObject({ ventas: 15000, esperado: 15000, ventas_transferencia: 0 })
      await corregir(c, v, 'transferencia')
      expect(await caja(c, id)).toMatchObject({ esperado: 0, ventas_transferencia: 15000 })
      await corregir(c, v, 'cuenta_corriente')
      expect(await caja(c, id)).toMatchObject({ esperado: 0, ventas_transferencia: 0, ventas_cuenta_corriente: 15000 })
      expect((await c.query(`select saldo::int from public.v_clientes where id = $1`, [cliente])).rows[0].saldo).toBe(15000)
      // No ve costos por haber corregido: los lotes siguen cerrados para ella.
      expect((await c.query(`select count(*)::int as n from public.lotes`)).rows[0].n).toBe(0)
      // Y sigue sin poder anular.
      await debeFallar(c, 'No tenés permiso', `select public.anular_venta($1, 'prueba')`, [v])
    })
  })

  it('no corrige ventas de la otra sucursal', async () => {
    await como('lorenzo', async (c) => {
      const { prod } = await preparar(c, 'Coca otra sucursal')
      const liceo = (await c.query(`select id from public.sucursales where nombre ilike 'liceo'`)).rows[0].id as string
      await c.query(`select public.cargar_stock_inicial($1, 5, null, null, $2)`, [prod, liceo])
      const v = (await c.query(`select public.confirmar_venta($1::jsonb) as id`, [JSON.stringify({ sucursal_id: liceo, forma_pago: 'efectivo', items: [{ producto_id: prod, cantidad: 1 }] })])).rows[0].id as string
      await cambiarUsuario(c, 'patricia')
      await debeFallar(c, 'otra sucursal', `select public.corregir_forma_pago($1, 'transferencia', 'prueba', null)`, [v])
    })
  })
})
