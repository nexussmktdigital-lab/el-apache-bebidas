import { describe, it, expect } from 'vitest'
import type { Client } from 'pg'
import { como, cambiarUsuario, debeFallar } from './_db'

// Lorena: administración. Patricia: ventas, caja y gastos. Thiago: solo vende. Las tres en Alta Córdoba.
// Encargada: administración de Liceo.
async function preparar(c: Client, nombre = 'Coca reparto') {
  const cat = (await c.query(`insert into public.categorias (nombre) values ($1) returning id`, [`Reparto ${nombre}`])).rows[0].id
  const prod = (await c.query(`select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ categoria_id: cat, nombre, costo_actual: 10000, margen_pct: 50 })])).rows[0].id as string
  await c.query(`select public.cargar_stock_inicial($1, 50, null, null)`, [prod])
  const cliente = (await c.query(`insert into public.clientes (nombre) values ($1) returning id`, [`Kiosco ${nombre}`])).rows[0].id as string
  return { prod, cliente }
}
/** Cada unidad vale 15.000. */
async function vender(c: Client, producto: string, forma: string, cliente: string | null = null, cantidad = 1) {
  return (await c.query(`select public.confirmar_venta($1::jsonb) as id`, [JSON.stringify({ cliente_id: cliente, forma_pago: forma, items: [{ producto_id: producto, cantidad }] })])).rows[0].id as string
}
const abrir = async (c: Client, inicial = 20000) => (await c.query(`select public.abrir_caja($1) as id`, [inicial])).rows[0].id as string
const cerrar = async (c: Client, id: string, contado: number, queda: number | null, nota = '') =>
  Number((await c.query(`select public.cerrar_caja($1, $2, $3, $4) as d`, [id, contado, nota, queda])).rows[0].d)
const NUMEROS = `esperado::int, ventas::int, devoluciones::int, ventas_transferencia::int, ventas_cuenta_corriente::int, efectivo_contado::int, efectivo_retirado::int, diferencia::int`
const caja = async (c: Client, id: string) => (await c.query(`select ${NUMEROS} from public.v_cajas where id = $1`, [id])).rows[0]
const apertura = async (c: Client) => (await c.query(`select efectivo_contado::int, efectivo_retirado::int, sin_caja::int from public.v_caja_apertura`)).rows[0]
const CARGAR = `select public.cargar_pago_venta($1, $2, $3)`
const cargar = (c: Client, venta: string, forma: string, cliente: string | null = null) => c.query(CARGAR, [venta, forma, cliente])
const venta = async (c: Client, id: string) =>
  (await c.query(`select forma_pago, forma_pago_anterior as anterior, estado, cliente_id, vence_el::text, public.fecha_ar(fecha)::text as dia from public.ventas where id = $1`, [id])).rows[0]
const stock = async (c: Client, id: string) => (await c.query(`select stock_actual from public.productos where id = $1`, [id])).rows[0].stock_actual as number
const saldo = async (c: Client, id: string) => (await c.query(`select saldo::int from public.v_clientes where id = $1`, [id])).rows[0].saldo as number
const movimientos = async (c: Client, v: string) => (await c.query(`select origen::text, medio::text, importe::int, caja_id from public.caja_movimientos where venta_id = $1 order by id`, [v])).rows

describe('retiro al cerrar la caja', () => {
  it('lo que no queda en la caja es el retiro, y la apertura siguiente lo sabe', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c, 20000)
      await vender(c, prod, 'efectivo', null, 2)
      expect(await cerrar(c, id, 50000, 10000)).toBe(0)
      expect(await caja(c, id)).toMatchObject({ esperado: 50000, efectivo_contado: 50000, efectivo_retirado: 40000, diferencia: 0 })
      expect(await apertura(c)).toEqual({ efectivo_contado: 50000, efectivo_retirado: 40000, sin_caja: 0 })
    })
  })

  it('el retiro no tapa una diferencia: sigue pidiendo la nota', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c, 20000)
      await vender(c, prod, 'efectivo')
      await debeFallar(c, 'escribí una nota', `select public.cerrar_caja($1, 30000, '', 10000)`, [id])
      expect(await cerrar(c, id, 30000, 10000, 'faltaron cinco mil')).toBe(-5000)
      expect(await caja(c, id)).toMatchObject({ esperado: 35000, efectivo_contado: 30000, efectivo_retirado: 20000, diferencia: -5000 })
    })
  })

  it('sin decir cuánto queda, queda todo; y no puede quedar más de lo contado ni un negativo', async () => {
    await como('lorena', async (c) => {
      const id = await abrir(c, 20000)
      await debeFallar(c, 'más efectivo del que contaste', `select public.cerrar_caja($1, 20000, '', 20001)`, [id])
      await debeFallar(c, 'no puede ser negativo', `select public.cerrar_caja($1, 20000, '', -1)`, [id])
      // Como llama la versión anterior de la web: sin el cuarto dato.
      await c.query(`select public.cerrar_caja($1, 20000, '')`, [id])
      expect(await caja(c, id)).toMatchObject({ efectivo_contado: 20000, efectivo_retirado: 0 })
      expect(await apertura(c)).toEqual({ efectivo_contado: 20000, efectivo_retirado: 0, sin_caja: 0 })
    })
  })

  it('retirar todo deja la caja en cero, y una caja cerrada no se toca', async () => {
    await como('patricia', async (c) => {
      const id = await abrir(c, 8000)
      expect(await cerrar(c, id, 8000, 0)).toBe(0)
      expect(await apertura(c)).toEqual({ efectivo_contado: 8000, efectivo_retirado: 8000, sin_caja: 0 })
      await debeFallar(c, 'ya está cerrada', `select public.cerrar_caja($1, 8000, '', 8000)`, [id])
      await debeFallar(c, 'permission denied', `update public.cajas set efectivo_retirado = 0 where id = $1`, [id])
    })
  })

  it('quien no maneja la caja no la cierra ni retira', async () => {
    await como('lorena', async (c) => {
      const id = await abrir(c, 5000)
      await cambiarUsuario(c, 'thiago')
      await debeFallar(c, 'no tenés permiso', `select public.cerrar_caja($1, 5000, '', 0)`, [id])
    })
  })
})

describe('ventas con el pago a definir', () => {
  it('la venta baja el stock pero no entra en la caja ni en la cuenta corriente', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await abrir(c, 20000)
      await cambiarUsuario(c, 'thiago')
      const v = await vender(c, prod, 'a_definir', cliente, 2)
      await cambiarUsuario(c, 'lorena')
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'a_definir', anterior: null, estado: 'confirmada', vence_el: null })
      expect(await stock(c, prod)).toBe(48)
      expect(await movimientos(c, v)).toEqual([])
      expect(await caja(c, id)).toMatchObject({ esperado: 20000, ventas: 0, ventas_transferencia: 0, ventas_cuenta_corriente: 0 })
      expect(await saldo(c, cliente)).toBe(0)
      // Es una venta como cualquier otra para los informes.
      expect((await c.query(`select total::int from public.v_ventas where id = $1`, [v])).rows[0].total).toBe(30000)
    })
  })

  it('al cargar que pagó en efectivo entra en la caja; Patricia puede, quien solo vende no', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c, 20000)
      await cambiarUsuario(c, 'thiago')
      const v = await vender(c, prod, 'a_definir')
      await debeFallar(c, 'no tenés permiso', CARGAR, [v, 'efectivo', null])
      await cambiarUsuario(c, 'patricia')
      await cargar(c, v, 'efectivo')
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'efectivo', anterior: 'a_definir' })
      expect(await movimientos(c, v)).toEqual([{ origen: 'venta', medio: 'efectivo', importe: 15000, caja_id: id }])
      await cambiarUsuario(c, 'lorena')
      expect(await caja(c, id)).toMatchObject({ esperado: 35000, ventas: 15000 })
      const quien = (await c.query(`select forma_pago_corregida_por_nombre as n from public.v_ventas where id = $1`, [v])).rows[0].n
      expect(quien).toBeTruthy()
    })
  })

  it('transferencia y cuenta corriente: van a su renglón y la deuda vence contando desde la venta', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await abrir(c, 0)
      const t = await vender(c, prod, 'a_definir')
      const cc = await vender(c, prod, 'a_definir', cliente, 2)
      const sinCliente = await vender(c, prod, 'a_definir')
      await cargar(c, t, 'transferencia')
      await cargar(c, cc, 'cuenta_corriente')
      await debeFallar(c, 'hay que elegir un cliente', CARGAR, [sinCliente, 'cuenta_corriente', null])
      await cargar(c, sinCliente, 'cuenta_corriente', cliente)
      expect(await caja(c, id)).toMatchObject({ esperado: 0, ventas: 0, ventas_transferencia: 15000, ventas_cuenta_corriente: 45000 })
      expect(await saldo(c, cliente)).toBe(45000)
      const v = await venta(c, cc)
      const plazo = (await c.query(`select coalesce((select plazo_cc_dias from public.configuracion limit 1), 15) as p`)).rows[0].p as number
      expect(v.vence_el).toBe((await c.query(`select ($1::date + $2::int)::text as d`, [v.dia, plazo])).rows[0].d)
      expect((await venta(c, sinCliente)).cliente_id).toBe(cliente)
    })
  })

  it('si el reparto vuelve con otra caja abierta, la plata entra en la de ese momento', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const anterior = await abrir(c, 10000)
      const v = await vender(c, prod, 'a_definir')
      expect(await cerrar(c, anterior, 10000, 10000)).toBe(0)
      const hoy = await abrir(c, 10000)
      await cargar(c, v, 'efectivo')
      expect(await caja(c, hoy)).toMatchObject({ esperado: 25000, ventas: 15000 })
      expect(await caja(c, anterior)).toMatchObject({ esperado: 10000, ventas: 0, diferencia: 0 })
      // Ya cobrada, se comporta como una venta de la caja de hoy.
      await c.query(`select public.corregir_forma_pago($1, 'transferencia', 'era transferencia', null)`, [v])
      expect(await caja(c, hoy)).toMatchObject({ esperado: 10000, ventas: 0, ventas_transferencia: 15000 })
      await c.query(`select public.anular_venta($1, 'devolvió todo')`, [v])
      expect(await caja(c, hoy)).toMatchObject({ esperado: 10000, ventas_transferencia: 0 })
    })
  })

  it('con la caja cerrada el efectivo queda anotado para la próxima apertura', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c, 10000)
      const v = await vender(c, prod, 'a_definir')
      await cerrar(c, id, 10000, 4000)
      await cargar(c, v, 'efectivo')
      expect(await movimientos(c, v)).toEqual([{ origen: 'venta', medio: 'efectivo', importe: 15000, caja_id: null }])
      expect(await apertura(c)).toEqual({ efectivo_contado: 10000, efectivo_retirado: 6000, sin_caja: 15000 })
    })
  })

  it('anular una venta a definir devuelve el stock y no mueve plata', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await abrir(c, 20000)
      const v = await vender(c, prod, 'a_definir', cliente, 3)
      expect(await stock(c, prod)).toBe(47)
      await c.query(`select public.anular_venta($1, 'no la quiso')`, [v])
      expect(await stock(c, prod)).toBe(50)
      expect(await movimientos(c, v)).toEqual([])
      expect(await caja(c, id)).toMatchObject({ esperado: 20000, devoluciones: 0 })
      expect(await saldo(c, cliente)).toBe(0)
      await debeFallar(c, 'está anulada', CARGAR, [v, 'efectivo', null])
    })
  })

  it('no se carga dos veces, no se vuelve a "a definir" y Corregir no la toca', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      await abrir(c, 0)
      const v = await vender(c, prod, 'a_definir')
      const CORREGIR = `select public.corregir_forma_pago($1, $2, 'prueba', null)`
      await debeFallar(c, 'todavía no tiene el pago cargado', CORREGIR, [v, 'efectivo'])
      await debeFallar(c, 'elegí cómo pagó', CARGAR, [v, 'a_definir', null])
      await cargar(c, v, 'efectivo')
      await debeFallar(c, 'ya tiene el pago cargado', CARGAR, [v, 'transferencia', null])
      await debeFallar(c, 'elegí la forma de pago', CORREGIR, [v, 'a_definir'])
      const comun = await vender(c, prod, 'efectivo')
      await debeFallar(c, 'ya tiene el pago cargado', CARGAR, [comun, 'transferencia', null])
      // "A definir" no es un medio de pago: ni para cobrar una cuenta ni para un gasto.
      await vender(c, prod, 'cuenta_corriente', cliente)
      await debeFallar(c, 'efectivo o por transferencia', `select public.registrar_pago($1, 1000, 'a_definir')`, [cliente])
      await debeFallar(c, 'violates check constraint', `insert into public.gastos (monto, categoria_id, medio_pago, pagado_a) values (100, (select id from public.gasto_categorias limit 1), 'a_definir', 'X')`)
    })
  })

  it('una venta de $ 0 no puede terminar en cuenta corriente', async () => {
    await como('lorenzo', async (c) => {
      const { prod, cliente } = await preparar(c)
      const v = (await c.query(`select public.confirmar_venta($1::jsonb) as id`, [JSON.stringify({ cliente_id: cliente, forma_pago: 'a_definir', total: 0, items: [{ producto_id: prod, cantidad: 1 }] })])).rows[0].id as string
      await debeFallar(c, 'no puede quedar en $ 0', CARGAR, [v, 'cuenta_corriente', null])
      await cargar(c, v, 'efectivo')
      expect(await movimientos(c, v)).toEqual([])
    })
  })

  it('cada sucursal carga los pagos de sus ventas', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const v = await vender(c, prod, 'a_definir')
      await cambiarUsuario(c, 'encargada')
      await debeFallar(c, 'otra sucursal', CARGAR, [v, 'efectivo', null])
      await cambiarUsuario(c, 'cami')
      await debeFallar(c, 'no tenés permiso', CARGAR, [v, 'efectivo', null])
      await cambiarUsuario(c, 'lorenzo')
      await cargar(c, v, 'efectivo')
      expect((await venta(c, v)).forma_pago).toBe('efectivo')
    })
  })
})
