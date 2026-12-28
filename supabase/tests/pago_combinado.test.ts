import { describe, it, expect } from 'vitest'
import type { Client } from 'pg'
import { como, cambiarUsuario, debeFallar } from './_db'

// Lorenzo: superusuario. Lorena: administración. Patricia: ventas, caja y gastos. Thiago: solo vende.
type Pagos = { efectivo?: number; transferencia?: number; cuenta_corriente?: number }

async function preparar(c: Client, nombre = 'Coca combinada') {
  const cat = (await c.query(`insert into public.categorias (nombre) values ($1) returning id`, [`Combinado ${nombre}`])).rows[0].id
  const prod = (await c.query(`select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ categoria_id: cat, nombre, costo_actual: 10000, margen_pct: 50 })])).rows[0].id as string
  await c.query(`select public.cargar_stock_inicial($1, 50, null, null)`, [prod])
  const cliente = (await c.query(`insert into public.clientes (nombre) values ($1) returning id`, [`Kiosco ${nombre}`])).rows[0].id as string
  return { prod, cliente }
}
const VENDER = `select public.confirmar_venta($1::jsonb) as id`
/** Cada unidad vale 15.000. */
const pedido = (producto: string, forma: string, pagos: Pagos | null, cliente: string | null = null, cantidad = 2, extra: object = {}) =>
  JSON.stringify({ cliente_id: cliente, forma_pago: forma, ...(pagos ? { pagos } : {}), items: [{ producto_id: producto, cantidad }], ...extra })
const vender = async (c: Client, producto: string, forma: string, pagos: Pagos | null = null, cliente: string | null = null, cantidad = 2, extra: object = {}) =>
  (await c.query(VENDER, [pedido(producto, forma, pagos, cliente, cantidad, extra)])).rows[0].id as string
const abrir = async (c: Client, inicial = 20000) => (await c.query(`select public.abrir_caja($1) as id`, [inicial])).rows[0].id as string
const cerrar = (c: Client, id: string, contado: number) => c.query(`select public.cerrar_caja($1, $2, '', $2)`, [id, contado])
const caja = async (c: Client, id: string) =>
  (await c.query(`select esperado::int, ventas::int, devoluciones::int, ventas_transferencia::int, ventas_cuenta_corriente::int from public.v_cajas where id = $1`, [id])).rows[0]
const venta = async (c: Client, id: string) =>
  (await c.query(
    `select forma_pago, forma_pago_anterior as anterior, estado, total::int, pago_efectivo::int as efectivo, pago_transferencia::int as transferencia,
            pago_cuenta_corriente::int as cuenta_corriente, cliente_id, vence_el is not null as vence
       from public.v_ventas where id = $1`, [id])).rows[0]
const stock = async (c: Client, id: string) => (await c.query(`select stock_actual from public.productos where id = $1`, [id])).rows[0].stock_actual as number
const saldo = async (c: Client, id: string) => (await c.query(`select saldo::int from public.v_clientes where id = $1`, [id])).rows[0].saldo as number
const movimientos = async (c: Client, v: string) => (await c.query(`select origen::text, medio::text, importe::int from public.caja_movimientos where venta_id = $1 order by id`, [v])).rows
const cuenta = async (c: Client, v: string) => (await c.query(`select tipo::text, importe::int, vence_el is not null as vence from public.cc_movimientos where venta_id = $1 order by id`, [v])).rows
const CARGAR = `select public.cargar_pago_venta($1, $2, $3, $4::jsonb)`
const CORREGIR = `select public.corregir_forma_pago($1, $2, $3, $4, $5::jsonb)`
const json = (p: Pagos | null) => (p ? JSON.stringify(p) : null)

describe('vender con pago combinado', () => {
  it('efectivo y transferencia: cada parte entra en la caja por su medio; lo hace cualquiera que vende', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c, 20000)
      await cambiarUsuario(c, 'thiago')
      const v = await vender(c, prod, 'combinado', { efectivo: 10000, transferencia: 20000 })
      await cambiarUsuario(c, 'lorena')
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'combinado', total: 30000, efectivo: 10000, transferencia: 20000, cuenta_corriente: 0, vence: false })
      expect(await movimientos(c, v)).toEqual([
        { origen: 'venta', medio: 'efectivo', importe: 10000 },
        { origen: 'venta', medio: 'transferencia', importe: 20000 },
      ])
      expect(await caja(c, id)).toMatchObject({ esperado: 30000, ventas: 10000, ventas_transferencia: 20000, ventas_cuenta_corriente: 0 })
      expect(await stock(c, prod)).toBe(48)
    })
  })

  it('con una parte en cuenta corriente: el cliente debe solo esa parte, con vencimiento', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await abrir(c, 0)
      const v = await vender(c, prod, 'combinado', { efectivo: 5000, transferencia: 7000, cuenta_corriente: 18000 }, cliente)
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'combinado', efectivo: 5000, transferencia: 7000, cuenta_corriente: 18000, vence: true })
      expect(await saldo(c, cliente)).toBe(18000)
      expect(await cuenta(c, v)).toEqual([{ tipo: 'venta', importe: 18000, vence: true }])
      expect(await caja(c, id)).toMatchObject({ esperado: 5000, ventas: 5000, ventas_transferencia: 7000, ventas_cuenta_corriente: 18000 })
    })
  })

  it('no acepta importes que no sumen el total, un solo medio, negativos ni cuenta corriente sin cliente', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      await debeFallar(c, 'suman $ 25.000 y el total de la venta es $ 30.000', VENDER, [pedido(prod, 'combinado', { efectivo: 10000, transferencia: 15000 })])
      await debeFallar(c, 'al menos dos medios', VENDER, [pedido(prod, 'combinado', { efectivo: 30000 })])
      await debeFallar(c, 'al menos dos medios', VENDER, [pedido(prod, 'combinado', null)])
      await debeFallar(c, 'no pueden ser negativos', VENDER, [pedido(prod, 'combinado', { efectivo: 40000, transferencia: -10000 })])
      await debeFallar(c, 'no son válidos', VENDER, [JSON.stringify({ forma_pago: 'combinado', pagos: { efectivo: 'mucho', transferencia: 1 }, items: [{ producto_id: prod, cantidad: 2 }] })])
      await debeFallar(c, 'hay que elegir un cliente', VENDER, [pedido(prod, 'combinado', { efectivo: 10000, cuenta_corriente: 20000 })])
      // Nada de eso dejó una venta a medias.
      expect(await stock(c, prod)).toBe(50)
      expect(await saldo(c, cliente)).toBe(0)
    })
  })

  it('las ventas de un solo medio guardan el total en ese medio, y las "a definir" nada', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      // Los importes sueltos no cuentan si la forma no es combinado.
      expect(await venta(c, await vender(c, prod, 'efectivo', { transferencia: 30000 }))).toMatchObject({ efectivo: 30000, transferencia: 0, cuenta_corriente: 0 })
      expect(await venta(c, await vender(c, prod, 'transferencia'))).toMatchObject({ efectivo: 0, transferencia: 30000, cuenta_corriente: 0 })
      expect(await venta(c, await vender(c, prod, 'cuenta_corriente', null, cliente))).toMatchObject({ efectivo: 0, transferencia: 0, cuenta_corriente: 30000 })
      expect(await venta(c, await vender(c, prod, 'a_definir'))).toMatchObject({ efectivo: 0, transferencia: 0, cuenta_corriente: 0 })
    })
  })

  it('con el total puesto a mano, los importes tienen que sumar lo que de verdad se cobra', async () => {
    await como('lorenzo', async (c) => {
      const { prod } = await preparar(c)
      await debeFallar(c, 'el total de la venta es $ 28.000', VENDER, [pedido(prod, 'combinado', { efectivo: 10000, transferencia: 20000 }, null, 2, { total: 28000 })])
      const v = await vender(c, prod, 'combinado', { efectivo: 10000, transferencia: 18000 }, null, 2, { total: 28000 })
      expect(await venta(c, v)).toMatchObject({ total: 28000, efectivo: 10000, transferencia: 18000 })
    })
  })

  it('los importes no se tocan a mano', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const v = await vender(c, prod, 'combinado', { efectivo: 10000, transferencia: 20000 })
      await debeFallar(c, 'permission denied', `update public.ventas set pago_efectivo = 30000, pago_transferencia = 0 where id = $1`, [v])
    })
  })
})

describe('anular una venta combinada', () => {
  it('devuelve cada parte por su medio, saca la deuda y repone el stock', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await abrir(c, 20000)
      const v = await vender(c, prod, 'combinado', { efectivo: 5000, transferencia: 7000, cuenta_corriente: 18000 }, cliente)
      await c.query(`select public.anular_venta($1, 'se arrepintió')`, [v])
      expect(await caja(c, id)).toMatchObject({ esperado: 20000, ventas: 5000, devoluciones: -5000, ventas_transferencia: 0, ventas_cuenta_corriente: 0 })
      expect(await saldo(c, cliente)).toBe(0)
      expect(await cuenta(c, v)).toEqual([{ tipo: 'venta', importe: 18000, vence: true }, { tipo: 'anulacion_venta', importe: -18000, vence: false }])
      expect(await stock(c, prod)).toBe(50)
      // La venta anulada conserva cómo se había pagado.
      expect(await venta(c, v)).toMatchObject({ estado: 'anulada', efectivo: 5000, transferencia: 7000, cuenta_corriente: 18000 })
    })
  })

  it('si es de una caja anterior, de la caja de hoy sale solo el efectivo que se devuelve', async () => {
    await como('lorenzo', async (c) => {
      const { prod } = await preparar(c)
      const ayer = await abrir(c, 0)
      const v = await vender(c, prod, 'combinado', { efectivo: 10000, transferencia: 20000 })
      await cerrar(c, ayer, 10000)
      const hoy = await abrir(c, 10000)
      await c.query(`select public.anular_venta($1, 'devolvió todo')`, [v])
      expect(await caja(c, hoy)).toMatchObject({ esperado: 0, devoluciones: -10000, ventas_transferencia: 0 })
      expect(await caja(c, ayer)).toMatchObject({ ventas: 10000, ventas_transferencia: 20000 })
    })
  })
})

describe('cargar combinado el pago de una venta a definir', () => {
  it('entra en la caja por cada medio y la parte de cuenta corriente va al cliente que se elige', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await abrir(c, 0)
      await cambiarUsuario(c, 'thiago')
      const v = await vender(c, prod, 'a_definir')
      await debeFallar(c, 'no tenés permiso', CARGAR, [v, 'combinado', null, json({ efectivo: 10000, transferencia: 20000 })])
      await cambiarUsuario(c, 'patricia')
      await debeFallar(c, 'suman $ 20.000', CARGAR, [v, 'combinado', null, json({ efectivo: 10000, transferencia: 10000 })])
      await debeFallar(c, 'hay que elegir un cliente', CARGAR, [v, 'combinado', null, json({ efectivo: 10000, cuenta_corriente: 20000 })])
      await c.query(CARGAR, [v, 'combinado', cliente, json({ efectivo: 10000, cuenta_corriente: 20000 })])
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'combinado', anterior: 'a_definir', efectivo: 10000, transferencia: 0, cuenta_corriente: 20000, cliente_id: cliente, vence: true })
      expect(await movimientos(c, v)).toEqual([
        { origen: 'venta', medio: 'efectivo', importe: 10000 },
        { origen: 'venta', medio: 'cuenta_corriente', importe: 20000 },
      ])
      await cambiarUsuario(c, 'lorena')
      expect(await caja(c, id)).toMatchObject({ esperado: 10000, ventas: 10000, ventas_cuenta_corriente: 20000 })
      expect(await saldo(c, cliente)).toBe(20000)
    })
  })

  it('como antes: con un solo medio no hace falta mandar importes', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const v = await vender(c, prod, 'a_definir')
      // Como llama la versión anterior de la web: sin el cuarto dato.
      await c.query(`select public.cargar_pago_venta($1, 'transferencia', null)`, [v])
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'transferencia', efectivo: 0, transferencia: 30000 })
    })
  })
})

describe('corregir hacia y desde un pago combinado', () => {
  it('de efectivo a combinado: sale de un medio lo que entra en el otro', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c, 0)
      const v = await vender(c, prod, 'efectivo')
      await debeFallar(c, 'al menos dos medios', CORREGIR, [v, 'combinado', 'era mitad y mitad', null, null])
      await c.query(CORREGIR, [v, 'combinado', 'era mitad y mitad', null, json({ efectivo: 12000, transferencia: 18000 })])
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'combinado', anterior: 'efectivo', efectivo: 12000, transferencia: 18000 })
      expect(await movimientos(c, v)).toEqual([
        { origen: 'venta', medio: 'efectivo', importe: 30000 },
        { origen: 'correccion', medio: 'efectivo', importe: -18000 },
        { origen: 'correccion', medio: 'transferencia', importe: 18000 },
      ])
      expect(await caja(c, id)).toMatchObject({ esperado: 12000, ventas: 12000, ventas_transferencia: 18000 })
    })
  })

  it('cambiar los importes de un combinado, y que no acepte los mismos', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c, 0)
      const v = await vender(c, prod, 'combinado', { efectivo: 10000, transferencia: 20000 })
      await debeFallar(c, 'ya tiene esos importes', CORREGIR, [v, 'combinado', 'nada', null, json({ efectivo: 10000, transferencia: 20000 })])
      await c.query(CORREGIR, [v, 'combinado', 'transfirió menos', null, json({ efectivo: 25000, transferencia: 5000 })])
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'combinado', anterior: 'combinado', efectivo: 25000, transferencia: 5000 })
      expect(await caja(c, id)).toMatchObject({ esperado: 25000, ventas: 25000, ventas_transferencia: 5000 })
    })
  })

  it('la cuenta corriente sigue a la parte que queda debiendo', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const v = await vender(c, prod, 'cuenta_corriente', null, cliente)
      expect(await saldo(c, cliente)).toBe(30000)
      // Pagó una parte en el momento.
      await c.query(CORREGIR, [v, 'combinado', 'dejó diez mil', null, json({ efectivo: 10000, cuenta_corriente: 20000 })])
      expect(await saldo(c, cliente)).toBe(20000)
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'combinado', cuenta_corriente: 20000, vence: true })
      // Al final pagó todo.
      await c.query(CORREGIR, [v, 'combinado', 'transfirió el resto', null, json({ efectivo: 10000, transferencia: 20000 })])
      expect(await saldo(c, cliente)).toBe(0)
      expect(await venta(c, v)).toMatchObject({ cuenta_corriente: 0, vence: false })
      expect(await cuenta(c, v)).toEqual([
        { tipo: 'venta', importe: 30000, vence: true },
        { tipo: 'ajuste', importe: -30000, vence: false },
        { tipo: 'venta', importe: 20000, vence: true },
        { tipo: 'ajuste', importe: -20000, vence: false },
      ])
    })
  })

  it('de combinado a un solo medio, y solo quien ya podía corregir', async () => {
    await como('lorena', async (c) => {
      const { prod } = await preparar(c)
      const id = await abrir(c, 0)
      const v = await vender(c, prod, 'combinado', { efectivo: 10000, transferencia: 20000 })
      await cambiarUsuario(c, 'patricia')
      await debeFallar(c, 'no tenés permiso', CORREGIR, [v, 'efectivo', 'pagó todo en efectivo', null, null])
      await cambiarUsuario(c, 'lorena')
      // Como llama la versión anterior de la web: sin el quinto dato.
      await c.query(`select public.corregir_forma_pago($1, 'efectivo', 'pagó todo en efectivo', null)`, [v])
      expect(await venta(c, v)).toMatchObject({ forma_pago: 'efectivo', anterior: 'combinado', efectivo: 30000, transferencia: 0 })
      expect(await caja(c, id)).toMatchObject({ esperado: 30000, ventas: 30000, ventas_transferencia: 0 })
    })
  })
})
