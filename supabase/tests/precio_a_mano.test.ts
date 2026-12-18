import { describe, it, expect } from 'vitest'
import type { Client } from 'pg'
import { como, cambiarUsuario, debeFallar } from './_db'

type Item = { producto_id: string; cantidad: number; precio?: number }

// Coca: costo 10000, 50 % → 15000 (especial 13000). Agua: costo 2000, 50 % → 3000.
async function preparar(c: Client) {
  const cat = (await c.query(`insert into public.categorias (nombre) values ('A mano pruebas') returning id`)).rows[0].id
  const guardar = async (datos: Record<string, unknown>) => (await c.query(`select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ categoria_id: cat, ...datos })])).rows[0].id as string
  const coca = await guardar({ nombre: 'Coca a mano', costo_actual: 10000, margen_pct: 50, precio_especial: 13000 })
  const agua = await guardar({ nombre: 'Agua a mano', costo_actual: 2000, margen_pct: 50 })
  for (const id of [coca, agua]) await c.query(`select public.cargar_stock_inicial($1, 20, null, null)`, [id])
  const cliente = (await c.query(`insert into public.clientes (nombre) values ('Cliente a mano') returning id`)).rows[0].id as string
  const especial = (await c.query(`insert into public.clientes (nombre, precio_especial) values ('Especial a mano', true) returning id`)).rows[0].id as string
  return { coca, agua, cliente, especial }
}

const pedido = (items: Item[], extra: Record<string, unknown> = {}) => JSON.stringify({ cliente_id: null, forma_pago: 'efectivo', items, ...extra })

async function vender(c: Client, items: Item[], extra: Record<string, unknown> = {}) {
  const id = (await c.query(`select public.confirmar_venta($1::jsonb) as id`, [pedido(items, extra)])).rows[0].id as string
  const v = (await c.query(`select total::int, ajuste::int, precio_a_mano from public.ventas where id = $1`, [id])).rows[0]
  const renglones = (await c.query(`select descripcion, precio_unitario::int as precio, precio_lista::int as lista, precio_especial as especial, subtotal::int from public.venta_items where venta_id = $1 order by descripcion`, [id])).rows
  return { id, total: v.total as number, ajuste: v.ajuste as number, aMano: v.precio_a_mano as boolean, renglones }
}

describe('precio a mano al vender', () => {
  it('Lorenzo cambia el precio de un renglón: vale para esa venta y el producto no cambia', async () => {
    await como('lorenzo', async (c) => {
      const { coca, agua } = await preparar(c)
      const v = await vender(c, [{ producto_id: coca, cantidad: 2, precio: 14000 }, { producto_id: agua, cantidad: 1 }])
      expect(v.renglones).toEqual([
        { descripcion: 'AGUA A MANO', precio: 3000, lista: null, especial: false, subtotal: 3000 },
        { descripcion: 'COCA A MANO', precio: 14000, lista: 15000, especial: false, subtotal: 28000 },
      ])
      expect(v).toMatchObject({ total: 31000, ajuste: 0, aMano: true })
      expect((await c.query(`select precio_venta::int from public.productos where id = $1`, [coca])).rows[0].precio_venta).toBe(15000)
      // La ganancia sale de lo cobrado.
      expect((await c.query(`select ganancia::int from public.v_ventas where id = $1`, [v.id])).rows[0].ganancia).toBe(31000 - 22000)
      // La venta siguiente vuelve al precio de siempre.
      const otra = await vender(c, [{ producto_id: coca, cantidad: 1 }])
      expect(otra).toMatchObject({ total: 15000, ajuste: 0, aMano: false })
    })
  })

  it('Lorenzo cambia el total: la diferencia queda como descuento o como recargo', async () => {
    await como('lorenzo', async (c) => {
      const { coca, agua } = await preparar(c)
      const items = [{ producto_id: coca, cantidad: 2 }, { producto_id: agua, cantidad: 1 }]
      const baja = await vender(c, items, { total: 30000 })
      expect(baja).toMatchObject({ total: 30000, ajuste: -3000, aMano: true })
      // Los renglones quedan con su precio.
      expect(baja.renglones.map((r) => [r.precio, r.lista])).toEqual([[3000, null], [15000, null]])
      const sube = await vender(c, items, { total: 35000 })
      expect(sube).toMatchObject({ total: 35000, ajuste: 2000, aMano: true })
      // Precio y total a mano juntos: el descuento se calcula sobre los renglones ya cambiados.
      const ambos = await vender(c, [{ producto_id: coca, cantidad: 2, precio: 14000 }], { total: 27000 })
      expect(ambos).toMatchObject({ total: 27000, ajuste: -1000, aMano: true })
      const v = (await c.query(`select total::int, ajuste::int, precio_a_mano, ganancia::int from public.v_ventas where id = $1`, [baja.id])).rows[0]
      expect(v).toEqual({ total: 30000, ajuste: -3000, precio_a_mano: true, ganancia: 30000 - 22000 })
    })
  })

  it('mandar el mismo precio o el mismo total no cuenta como cambio, lo haga quien lo haga', async () => {
    await como('lorena', async (c) => {
      const { coca } = await preparar(c)
      await cambiarUsuario(c, 'thiago')
      const v = await vender(c, [{ producto_id: coca, cantidad: 2, precio: 15000 }], { total: 30000 })
      expect(v).toMatchObject({ total: 30000, ajuste: 0, aMano: false })
      expect(v.renglones[0].lista).toBeNull()
    })
  })

  it('nadie más que el superusuario cambia el precio o el total, y la venta no queda hecha', async () => {
    await como('lorena', async (c) => {
      const { coca } = await preparar(c)
      for (const usuario of ['lorena', 'thiago', 'patricia'] as const) {
        await cambiarUsuario(c, usuario)
        await debeFallar(c, 'Solo el superusuario puede cambiar el precio', `select public.confirmar_venta($1::jsonb)`, [pedido([{ producto_id: coca, cantidad: 1, precio: 100 }])])
        await debeFallar(c, 'Solo el superusuario puede cambiar el total', `select public.confirmar_venta($1::jsonb)`, [pedido([{ producto_id: coca, cantidad: 1 }], { total: 100 })])
      }
      await cambiarUsuario(c, 'lorena')
      expect((await c.query(`select stock_actual::int from public.v_productos where id = $1`, [coca])).rows[0].stock_actual).toBe(20)
      expect((await c.query(`select count(*)::int as n from public.venta_items where producto_id = $1`, [coca])).rows[0].n).toBe(0)
      // Tampoco tocando la tabla a mano.
      await debeFallar(c, 'permission denied', `update public.ventas set ajuste = -1`)
      await debeFallar(c, 'permission denied', `update public.venta_items set precio_unitario = 1`)
    })
  })

  it('con cliente de precio especial, el precio a mano pisa al especial y guarda el que correspondía', async () => {
    await como('lorenzo', async (c) => {
      const { coca, especial } = await preparar(c)
      const v = await vender(c, [{ producto_id: coca, cantidad: 1, precio: 12000 }], { cliente_id: especial })
      expect(v.renglones).toEqual([{ descripcion: 'COCA A MANO', precio: 12000, lista: 13000, especial: false, subtotal: 12000 }])
      const sin = await vender(c, [{ producto_id: coca, cantidad: 1 }], { cliente_id: especial })
      expect(sin.renglones[0]).toMatchObject({ precio: 13000, lista: null, especial: true })
      expect(sin.aMano).toBe(false)
    })
  })

  it('la cuenta corriente y la caja toman lo cobrado, y al anular vuelve todo', async () => {
    await como('lorenzo', async (c) => {
      const { coca, cliente } = await preparar(c)
      const caja = (await c.query(`select public.abrir_caja(0) as id`)).rows[0].id
      const cc = await vender(c, [{ producto_id: coca, cantidad: 2 }], { cliente_id: cliente, forma_pago: 'cuenta_corriente', total: 25000 })
      const saldo = async () => (await c.query(`select saldo::int from public.v_clientes where id = $1`, [cliente])).rows[0].saldo
      expect(await saldo()).toBe(25000)
      const ef = await vender(c, [{ producto_id: coca, cantidad: 1, precio: 14000 }], { total: 13500 })
      const enCaja = async () => (await c.query(`select coalesce(sum(importe), 0)::int as n from public.caja_movimientos where caja_id = $1 and medio = 'efectivo'`, [caja])).rows[0].n
      expect(await enCaja()).toBe(13500)

      await c.query(`select public.anular_venta($1, 'prueba')`, [cc.id])
      expect(await saldo()).toBe(0)
      await c.query(`select public.anular_venta($1, 'prueba')`, [ef.id])
      expect(await enCaja()).toBe(0)
      expect((await c.query(`select stock_actual::int from public.v_productos where id = $1`, [coca])).rows[0].stock_actual).toBe(20)
    })
  })

  it('no acepta precios ni totales negativos, y sí un regalo en $ 0 que no sea a cuenta corriente', async () => {
    await como('lorenzo', async (c) => {
      const { coca, cliente } = await preparar(c)
      await debeFallar(c, 'no puede ser negativo', `select public.confirmar_venta($1::jsonb)`, [pedido([{ producto_id: coca, cantidad: 1, precio: -1 }])])
      await debeFallar(c, 'no puede ser negativo', `select public.confirmar_venta($1::jsonb)`, [pedido([{ producto_id: coca, cantidad: 1 }], { total: -1 })])
      await debeFallar(c, 'no puede quedar en $ 0', `select public.confirmar_venta($1::jsonb)`, [pedido([{ producto_id: coca, cantidad: 1 }], { cliente_id: cliente, forma_pago: 'cuenta_corriente', total: 0 })])
      const regalo = await vender(c, [{ producto_id: coca, cantidad: 1 }], { total: 0 })
      expect(regalo).toMatchObject({ total: 0, ajuste: -15000, aMano: true })
      expect((await c.query(`select ganancia::int from public.v_ventas where id = $1`, [regalo.id])).rows[0].ganancia).toBe(-10000)
    })
  })

  it('los informes por producto y por categoría reparten el descuento y coinciden con el total cobrado', async () => {
    await como('lorenzo', async (c) => {
      const { coca, agua } = await preparar(c)
      // Renglones 30000 + 6000 = 36000, cobrado 30000: a cada renglón le toca 5/6.
      await vender(c, [{ producto_id: coca, cantidad: 2 }, { producto_id: agua, cantidad: 2 }], { total: 30000 })
      const top = await c.query(`select producto, ventas::int, ganancia::int from public.productos_mas_vendidos(public.hoy_ar(), public.hoy_ar(), 50) where producto in ('COCA A MANO', 'AGUA A MANO') order by ventas desc`)
      expect(top.rows).toEqual([
        { producto: 'COCA A MANO', ventas: 25000, ganancia: 5000 },
        { producto: 'AGUA A MANO', ventas: 5000, ganancia: 1000 },
      ])
      const cat = await c.query(`select ventas::int from public.ventas_por_categoria(public.hoy_ar(), public.hoy_ar()) where categoria = 'A MANO PRUEBAS'`)
      expect(cat.rows[0].ventas).toBe(30000)
      const dia = await c.query(`select sum(ventas)::int as ventas from public.v_ventas_por_dia where dia = public.hoy_ar()`)
      expect(dia.rows[0].ventas).toBeGreaterThanOrEqual(30000)
    })
  })
})
