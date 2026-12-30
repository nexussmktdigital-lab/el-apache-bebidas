import { describe, it, expect } from 'vitest'
import type { Client } from 'pg'
import { como, cambiarUsuario, debeFallar } from './_db'

const CORREGIR = `select public.corregir_forma_pago($1, $2, $3, $4)`

async function preparar(c: Client) {
  const cat = (await c.query(`insert into public.categorias (nombre) values ('Forma de pago pruebas') returning id`)).rows[0].id
  const prod = (await c.query(`select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ categoria_id: cat, nombre: 'Coca corrección', costo_actual: 10000, margen_pct: 50 })])).rows[0].id as string
  await c.query(`select public.cargar_stock_inicial($1, 20, null, null)`, [prod])
  const cliente = (await c.query(`insert into public.clientes (nombre, cuenta_corriente) values ('Kiosco de cuenta', true) returning id`)).rows[0].id as string
  return { prod, cliente }
}

async function vender(c: Client, producto: string, cliente: string | null, forma: string) {
  return (await c.query(`select public.confirmar_venta($1::jsonb) as id`, [JSON.stringify({ cliente_id: cliente, forma_pago: forma, items: [{ producto_id: producto, cantidad: 2 }] })])).rows[0].id as string
}

const saldo = async (c: Client, id: string) => (await c.query(`select saldo::int from public.v_clientes where id = $1`, [id])).rows[0].saldo as number
const stock = async (c: Client, id: string) => (await c.query(`select stock_actual::int as n from public.v_productos where id = $1`, [id])).rows[0].n as number
const venta = async (c: Client, id: string) => (await c.query(`select numero, forma_pago, total::int, vence_el is not null as vence, vence_el - dia as plazo, cliente_id, fecha, forma_pago_anterior, forma_pago_motivo, forma_pago_corregida_por_nombre from public.v_ventas where id = $1`, [id])).rows[0]

/** Pasa una venta a días anteriores (solo para probar: en el sistema la fecha no se cambia). */
async function atrasar(c: Client, id: string, dias: number) {
  await cambiarUsuario(c, 'servidor')
  await c.query(`select set_config('app.permitir_venta', '1', true)`)
  await c.query(`update public.ventas set fecha = fecha - make_interval(days => $2) where id = $1`, [id, dias])
  await c.query(`select set_config('app.permitir_venta', '0', true)`)
}

describe('cliente de cuenta corriente', () => {
  it('arranca sin marcar y lo marcan quienes administran, no Ventas y cobros', async () => {
    await como('lorena', async (c) => {
      const id = (await c.query(`insert into public.clientes (nombre) values ('Cliente nuevo') returning id`)).rows[0].id
      const leer = async () => (await c.query(`select cuenta_corriente from public.v_clientes where id = $1`, [id])).rows[0].cuenta_corriente
      expect(await leer()).toBe(false)
      await c.query(`update public.clientes set cuenta_corriente = true where id = $1`, [id])
      expect(await leer()).toBe(true)
      await cambiarUsuario(c, 'thiago')
      expect((await c.query(`update public.clientes set cuenta_corriente = false where id = $1`, [id])).rowCount).toBe(0)
      expect(await leer()).toBe(true)
    })
  })
})

describe('corregir la forma de pago', () => {
  it('de contado a cuenta corriente: suma la deuda y no toca número, fecha, total ni stock', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await vender(c, prod, cliente, 'efectivo')
      const antes = await venta(c, id)
      expect(await saldo(c, cliente)).toBe(0)
      expect(await stock(c, prod)).toBe(18)

      await c.query(CORREGIR, [id, 'cuenta_corriente', 'se olvidó de cambiarla', null])

      const v = await venta(c, id)
      expect(v).toMatchObject({ numero: antes.numero, total: 30000, forma_pago: 'cuenta_corriente', vence: true, forma_pago_anterior: 'efectivo', forma_pago_motivo: 'SE OLVIDÓ DE CAMBIARLA' })
      expect(v.fecha).toEqual(antes.fecha)
      expect(v.forma_pago_corregida_por_nombre).toBeTruthy()
      expect(await saldo(c, cliente)).toBe(30000)
      expect(await stock(c, prod)).toBe(18)
    })
  })

  it('de cuenta corriente a contado: descuenta la deuda y saca el vencimiento', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await vender(c, prod, cliente, 'cuenta_corriente')
      expect(await saldo(c, cliente)).toBe(30000)
      await c.query(CORREGIR, [id, 'transferencia', 'pagó en el momento', null])
      expect(await venta(c, id)).toMatchObject({ forma_pago: 'transferencia', vence: false, cliente_id: cliente })
      expect(await saldo(c, cliente)).toBe(0)
    })
  })

  it('entre efectivo y transferencia no mueve la cuenta corriente', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await vender(c, prod, cliente, 'efectivo')
      await c.query(CORREGIR, [id, 'transferencia', 'transfirió', null])
      expect((await venta(c, id)).forma_pago).toBe('transferencia')
      expect((await c.query(`select count(*)::int as n from public.cc_movimientos where cliente_id = $1`, [cliente])).rows[0].n).toBe(0)
    })
  })

  it('una venta sin cliente necesita que se elija uno; si ya tiene, no se cambia', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await vender(c, prod, null, 'efectivo')
      await debeFallar(c, 'hay que elegir un cliente', CORREGIR, [id, 'cuenta_corriente', 'x', null])
      await c.query(CORREGIR, [id, 'cuenta_corriente', 'era de kiosco', cliente])
      expect((await venta(c, id)).cliente_id).toBe(cliente)
      expect(await saldo(c, cliente)).toBe(30000)
      const otro = (await c.query(`insert into public.clientes (nombre) values ('Otro cliente') returning id`)).rows[0].id
      await debeFallar(c, 'ya tiene un cliente', CORREGIR, [id, 'efectivo', 'x', otro])
    })
  })

  it('anular después de corregir deja la cuenta corriente en cero', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await vender(c, prod, cliente, 'efectivo')
      await c.query(CORREGIR, [id, 'cuenta_corriente', 'error', null])
      await c.query(`select public.anular_venta($1, 'devolvió')`, [id])
      expect(await saldo(c, cliente)).toBe(0)
      expect(await stock(c, prod)).toBe(20)
      await debeFallar(c, 'está anulada', CORREGIR, [id, 'efectivo', 'x', null])
    })
  })

  it('pide motivo y una forma distinta', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await vender(c, prod, cliente, 'efectivo')
      await debeFallar(c, 'Indicá el motivo', CORREGIR, [id, 'cuenta_corriente', '  ', null])
      await debeFallar(c, 'ya tiene esa forma', CORREGIR, [id, 'efectivo', 'x', null])
      await debeFallar(c, 'Elegí la forma', CORREGIR, [id, null, 'x', null])
    })
  })

  it('Ventas y cobros no corrige; los que manejan la caja, solo las del día; el superusuario, cualquiera', async () => {
    await como('lorena', async (c) => {
      const { prod, cliente } = await preparar(c)
      const id = await vender(c, prod, cliente, 'efectivo')
      await cambiarUsuario(c, 'thiago')
      await debeFallar(c, 'No tenés permiso', CORREGIR, [id, 'cuenta_corriente', 'x', null])
      // Ventas, caja y gastos corrige las del día de su sucursal, aunque la venta la haya cargado otro.
      await cambiarUsuario(c, 'patricia')
      await c.query(CORREGIR, [id, 'transferencia', 'pagó por transferencia', null])
      const corregida = await venta(c, id)
      expect(corregida).toMatchObject({ forma_pago: 'transferencia', forma_pago_anterior: 'efectivo', forma_pago_motivo: 'PAGÓ POR TRANSFERENCIA' })
      expect(String(corregida.forma_pago_corregida_por_nombre).toUpperCase()).toBe('PATRICIA')
      await c.query(CORREGIR, [id, 'efectivo', 'era efectivo nomás', null])
      await atrasar(c, id, 3)
      await cambiarUsuario(c, 'patricia')
      await debeFallar(c, 'Solo el superusuario', CORREGIR, [id, 'cuenta_corriente', 'x', null])
      await cambiarUsuario(c, 'lorena')
      await debeFallar(c, 'Solo el superusuario', CORREGIR, [id, 'cuenta_corriente', 'x', null])
      await cambiarUsuario(c, 'lorenzo')
      await c.query(CORREGIR, [id, 'cuenta_corriente', 'quedó de contado', null])
      // El plazo corre desde el día de la venta.
      const plazo = (await c.query(`select plazo_cc_dias::int as n from public.configuracion`)).rows[0].n
      expect((await venta(c, id)).plazo).toBe(plazo)
      expect(await saldo(c, cliente)).toBe(30000)
    })
  })
})
