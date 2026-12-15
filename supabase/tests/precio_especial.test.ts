import { describe, it, expect } from 'vitest'
import type { Client } from 'pg'
import { como, cambiarUsuario, debeFallar } from './_db'

// Coca: costo 10000, 50 % → precio normal 15000. Agua: costo 2000, 50 % → 3000.
async function preparar(c: Client) {
  const cat = (await c.query(`insert into public.categorias (nombre) values ('Especial pruebas') returning id`)).rows[0].id
  const guardar = async (datos: Record<string, unknown>) => (await c.query(`select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ categoria_id: cat, ...datos })])).rows[0].id as string
  const coca = await guardar({ nombre: 'Coca especial', costo_actual: 10000, margen_pct: 50, precio_especial: 13000 })
  const agua = await guardar({ nombre: 'Agua sin especial', costo_actual: 2000, margen_pct: 50 })
  for (const id of [coca, agua]) await c.query(`select public.cargar_stock_inicial($1, 20, null, null)`, [id])
  const especial = (await c.query(`insert into public.clientes (nombre, precio_especial) values ('Federico', true) returning id`)).rows[0].id as string
  const normal = (await c.query(`insert into public.clientes (nombre) values ('Cliente normal') returning id`)).rows[0].id as string
  return { coca, agua, especial, normal }
}

async function vender(c: Client, cliente_id: string | null, items: Array<{ producto_id: string; cantidad: number }>, forma = 'efectivo') {
  const id = (await c.query(`select public.confirmar_venta($1::jsonb) as id`, [JSON.stringify({ cliente_id, forma_pago: forma, items })])).rows[0].id
  const v = (await c.query(`select total::int from public.ventas where id = $1`, [id])).rows[0]
  const items2 = (await c.query(`select descripcion, precio_unitario::int as precio, precio_especial from public.venta_items where venta_id = $1 order by descripcion`, [id])).rows
  return { id, total: v.total as number, items: items2 }
}

describe('precio especial', () => {
  it('el cliente con precio especial paga el especial en los productos que lo tienen y el normal en el resto', async () => {
    await como('lorena', async (c) => {
      const { coca, agua, especial } = await preparar(c)
      const v = await vender(c, especial, [{ producto_id: coca, cantidad: 2 }, { producto_id: agua, cantidad: 1 }], 'cuenta_corriente')
      expect(v.items).toEqual([
        { descripcion: 'AGUA SIN ESPECIAL', precio: 3000, precio_especial: false },
        { descripcion: 'COCA ESPECIAL', precio: 13000, precio_especial: true },
      ])
      expect(v.total).toBe(2 * 13000 + 3000)
      // La cuenta corriente se debita con el total real.
      const saldo = (await c.query(`select saldo::int from public.v_clientes where id = $1`, [especial])).rows[0].saldo
      expect(saldo).toBe(29000)
      // La ganancia sale del precio cobrado (la ve solo el superusuario).
      await cambiarUsuario(c, 'lorenzo')
      const g = (await c.query(`select ganancia::int from public.v_ventas where id = $1`, [v.id])).rows[0].ganancia
      expect(g).toBe(2 * (13000 - 10000) + (3000 - 2000))
    })
  })

  it('un cliente normal o una venta sin cliente pagan el precio normal', async () => {
    await como('lorena', async (c) => {
      const { coca, normal } = await preparar(c)
      expect((await vender(c, normal, [{ producto_id: coca, cantidad: 1 }])).total).toBe(15000)
      expect((await vender(c, null, [{ producto_id: coca, cantidad: 1 }])).total).toBe(15000)
    })
  })

  it('Ventas y cobros vende con el precio especial, pero no lo cambia ni marca clientes', async () => {
    await como('lorena', async (c) => {
      const { coca, especial } = await preparar(c)
      await cambiarUsuario(c, 'thiago')
      expect((await vender(c, especial, [{ producto_id: coca, cantidad: 1 }])).total).toBe(13000)
      // Ve el precio especial para poder vender.
      expect((await c.query(`select precio_especial::int from public.v_productos where id = $1`, [coca])).rows[0].precio_especial).toBe(13000)
      await debeFallar(c, 'No tenés permiso', `select public.guardar_producto($1::jsonb)`, [JSON.stringify({ id: coca, nombre: 'x', precio_especial: 1 })])
      const p = await c.query(`update public.productos set precio_especial = 1 where id = $1`, [coca])
      expect(p.rowCount).toBe(0)
      const cl = await c.query(`update public.clientes set precio_especial = false where id = $1`, [especial])
      expect(cl.rowCount).toBe(0)
    })
  })

  it('el precio especial se pone a mano, se puede sacar y queda en el historial; el aumento masivo no lo toca', async () => {
    await como('lorenzo', async (c) => {
      const { coca } = await preparar(c)
      await c.query(`select public.guardar_producto($1::jsonb)`, [JSON.stringify({ id: coca, nombre: 'Coca especial', precio_especial: 12500 })])
      await c.query(`select public.aumentar_precios(10, null, null)`)
      let p = (await c.query(`select precio_venta::int, precio_especial::int, especial_bajo_costo from public.v_productos where id = $1`, [coca])).rows[0]
      expect(p.precio_especial).toBe(12500)
      expect(p.precio_venta).toBeGreaterThan(15000)
      expect(p.especial_bajo_costo).toBe(false)

      const h = await c.query(`select motivo, precio_especial::int from public.precios_historial where producto_id = $1 order by id`, [coca])
      expect(h.rows.filter((r) => r.motivo === 'precio especial').map((r) => r.precio_especial)).toEqual([13000, 12500])

      // Debajo del costo: aviso.
      await c.query(`select public.guardar_producto($1::jsonb)`, [JSON.stringify({ id: coca, nombre: 'Coca especial', precio_especial: 9000 })])
      p = (await c.query(`select especial_bajo_costo from public.v_productos where id = $1`, [coca])).rows[0]
      expect(p.especial_bajo_costo).toBe(true)

      // Vacío: sin precio especial.
      await c.query(`select public.guardar_producto($1::jsonb)`, [JSON.stringify({ id: coca, nombre: 'Coca especial', precio_especial: '' })])
      expect((await c.query(`select precio_especial from public.productos where id = $1`, [coca])).rows[0].precio_especial).toBeNull()

      // Si no viene en los datos, no se toca.
      await c.query(`select public.guardar_producto($1::jsonb)`, [JSON.stringify({ id: coca, nombre: 'Coca especial', precio_especial: 11000 })])
      await c.query(`select public.guardar_producto($1::jsonb)`, [JSON.stringify({ id: coca, nombre: 'Coca especial', stock_minimo: 3 })])
      expect((await c.query(`select precio_especial::int from public.productos where id = $1`, [coca])).rows[0].precio_especial).toBe(11000)

      await debeFallar(c, 'check', `update public.productos set precio_especial = -1 where id = $1`, [coca])
    })
  })

  it('si el cliente deja de tener precio especial, las ventas nuevas van al precio normal y las viejas no cambian', async () => {
    await como('lorena', async (c) => {
      const { coca, especial } = await preparar(c)
      const antes = await vender(c, especial, [{ producto_id: coca, cantidad: 1 }])
      await c.query(`update public.clientes set precio_especial = false where id = $1`, [especial])
      const despues = await vender(c, especial, [{ producto_id: coca, cantidad: 1 }])
      expect(despues.total).toBe(15000)
      expect((await c.query(`select total::int from public.ventas where id = $1`, [antes.id])).rows[0].total).toBe(13000)
    })
  })
})
