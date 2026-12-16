import { describe, it, expect } from 'vitest'
import type { Client } from 'pg'
import { cambiarUsuario, como, debeFallar, USUARIOS } from './_db'

const AC = 'a17a0000-0000-4000-8000-000000000001'
const LICEO = '11ce0000-0000-4000-8000-000000000002'

async function uno<T = Record<string, unknown>>(c: Client, sql: string, params: unknown[] = []): Promise<T> {
  return (await c.query(sql, params)).rows[0] as T
}

/** Producto con costo 1000 y precio 2000. */
async function producto(c: Client, nombre: string): Promise<string> {
  return (await uno<{ id: string }>(c, `select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ nombre, costo_actual: 1000, margen_pct: 0, precio_manual: 2000 })])).id
}

const comprar = async (c: Client, prod: string, cantidad: number, extra: Record<string, unknown> = {}, sucursal?: string) =>
  (await uno<{ id: string }>(c, `select public.registrar_compra($1::jsonb) as id`, [
    JSON.stringify({ sucursal_id: sucursal, items: [{ producto_id: prod, cantidad, costo_unitario: 1000, ...extra }] }),
  ])).id

const vender = async (c: Client, prod: string, cantidad: number, extra: Record<string, unknown> = {}) =>
  (await uno<{ id: string }>(c, `select public.confirmar_venta($1::jsonb) as id`, [JSON.stringify({ forma_pago: 'efectivo', items: [{ producto_id: prod, cantidad }], ...extra })])).id

const VENDER = `select public.confirmar_venta($1::jsonb)`
const venta = (prod: string, cantidad: number, extra: Record<string, unknown> = {}) => [JSON.stringify({ forma_pago: 'efectivo', items: [{ producto_id: prod, cantidad }], ...extra })]

async function stocks(c: Client, prod: string) {
  const r = await uno<{ total: number; stocks: Record<string, { actual: number; minimo: number; vence: string | null }> }>(c, `select stock_actual as total, stocks from public.v_productos where id = $1`, [prod])
  return { total: r.total, ac: r.stocks[AC].actual, liceo: r.stocks[LICEO].actual }
}

/** 10 en Alta Córdoba y 5 en Liceo. */
async function preparar(c: Client, nombre: string) {
  const prod = await producto(c, nombre)
  await comprar(c, prod, 10)
  await comprar(c, prod, 5, {}, LICEO)
  return prod
}

describe('stock por sucursal', () => {
  it('cada ingreso suma solo en su sucursal; sin sucursal va a Alta Córdoba', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc ingreso')
      expect(await stocks(c, prod)).toEqual({ total: 15, ac: 10, liceo: 5 })
    })
  })

  it('una venta descuenta de la sucursal de quien vende y no toca la otra', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc venta')
      await cambiarUsuario(c, 'cami')
      const id = await vender(c, prod, 2)
      expect(await uno(c, `select sucursal from public.v_ventas where id = $1`, [id])).toEqual({ sucursal: 'Liceo' })
      expect(await stocks(c, prod)).toEqual({ total: 13, ac: 10, liceo: 3 })
      await cambiarUsuario(c, 'thiago')
      await vender(c, prod, 4)
      expect(await stocks(c, prod)).toEqual({ total: 9, ac: 6, liceo: 3 })
    })
  })

  it('no vende stock de la otra sucursal aunque el total alcance', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc corta')
      await cambiarUsuario(c, 'cami')
      await debeFallar(c, 'No alcanza el stock', VENDER, venta(prod, 6))
      expect(await stocks(c, prod)).toEqual({ total: 15, ac: 10, liceo: 5 })
    })
  })

  it('anular devuelve el stock a la sucursal de la venta, la anule quien sea', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc anular')
      await cambiarUsuario(c, 'cami')
      const id = await vender(c, prod, 3)
      await cambiarUsuario(c, 'lorenzo')
      await c.query(`select public.anular_venta($1, 'prueba')`, [id])
      expect(await stocks(c, prod)).toEqual({ total: 15, ac: 10, liceo: 5 })
    })
  })

  it('el mínimo es de cada sucursal', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc minimo')
      await c.query(`select public.fijar_minimo($1, 6, $2)`, [prod, LICEO])
      const r = await uno<{ stock_bajo: boolean; stocks: Record<string, { minimo: number }> }>(c, `select stock_bajo, stocks from public.v_productos where id = $1`, [prod])
      expect([r.stocks[AC].minimo, r.stocks[LICEO].minimo, r.stock_bajo]).toEqual([0, 6, true])
      await cambiarUsuario(c, 'lorena')
      await debeFallar(c, 'otra sucursal', `select public.fijar_minimo($1, 1, $2)`, [prod, LICEO])
      await c.query(`select public.fijar_minimo($1, 2)`, [prod])
    })
  })

  it('el stock de cada sucursal es la suma de sus movimientos y la suma de sus lotes', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc cuadre')
      await vender(c, prod, 3, { sucursal_id: LICEO })
      await c.query(`select public.trasladar_stock($1::jsonb)`, [JSON.stringify({ origen_id: AC, destino_id: LICEO, items: [{ producto_id: prod, cantidad: 4 }] })])
      await cambiarUsuario(c, 'servidor')
      const r = await uno(c, `
        select count(*)::int as desfasados from public.stock_sucursal s
         where s.stock_actual <> coalesce((select sum(m.cantidad) from public.movimientos_stock m where m.producto_id = s.producto_id and m.sucursal_id = s.sucursal_id), 0)
            or s.stock_actual <> coalesce((select sum(l.cantidad_disponible) from public.lotes l where l.producto_id = s.producto_id and l.sucursal_id = s.sucursal_id), 0)`)
      expect(r.desfasados).toBe(0)
      const t = await uno(c, `select count(*)::int as desfasados from public.productos p where p.stock_actual <> (select sum(stock_actual) from public.stock_sucursal s where s.producto_id = p.id)`)
      expect(t.desfasados).toBe(0)
    })
  })
})

describe('carga inicial de una sucursal', () => {
  const CARGAR = `select public.cargar_stock_sucursal($1::jsonb) as n`
  it('carga varios productos y rechaza los que ya tuvieron movimientos ahí', async () => {
    await como('lorenzo', async (c) => {
      const a = await producto(c, 'Suc inicial a')
      const b = await producto(c, 'Suc inicial b')
      await comprar(c, a, 7) // en Alta Córdoba no molesta
      const datos = [JSON.stringify({ sucursal_id: LICEO, items: [{ producto_id: a, cantidad: 3, fecha_vencimiento: '2027-05-05' }, { producto_id: b, cantidad: 2 }] })]
      expect((await uno(c, CARGAR, datos)).n).toBe(2)
      expect(await stocks(c, a)).toEqual({ total: 10, ac: 7, liceo: 3 })
      await debeFallar(c, 'ya tiene movimientos', CARGAR, datos)
      expect((await stocks(c, b)).liceo).toBe(2)
    })
  })
  it('es solo del superusuario', async () => {
    await como('encargada', (c) => debeFallar(c, 'no tenés permiso', CARGAR, [JSON.stringify({ sucursal_id: LICEO, items: [{ producto_id: LICEO, cantidad: 1 }] })]))
  })
})

describe('traslados', () => {
  const TRASLADAR = `select public.trasladar_stock($1::jsonb) as numero`
  const t = (items: unknown[], extra: Record<string, unknown> = {}) => [JSON.stringify({ origen_id: AC, destino_id: LICEO, nota: 'camioneta', items, ...extra })]

  it('baja en el origen por vencimiento y entra en el destino con el mismo vencimiento y costo', async () => {
    await como('lorenzo', async (c) => {
      const prod = await producto(c, 'Tras fefo')
      await comprar(c, prod, 10, { costo_unitario: 900, fecha_vencimiento: '2027-06-01' })
      await comprar(c, prod, 4, { costo_unitario: 1100, fecha_vencimiento: '2027-02-01' })
      const { numero } = await uno<{ numero: number }>(c, TRASLADAR, t([{ producto_id: prod, cantidad: 6 }]))
      expect(await stocks(c, prod)).toEqual({ total: 14, ac: 8, liceo: 6 })
      const lotes = (await c.query(`select fecha_vencimiento::text as vence, cantidad_disponible as n, costo_unitario::int as costo from public.lotes where producto_id = $1 and sucursal_id = $2 order by 1`, [prod, LICEO])).rows
      expect(lotes).toEqual([{ vence: '2027-02-01', n: 4, costo: 1100 }, { vence: '2027-06-01', n: 2, costo: 900 }])
      // El costo del producto no cambia por trasladarlo.
      expect((await uno(c, `select costo_actual::int as n from public.v_productos where id = $1`, [prod])).n).toBe(1100)
      const v = await uno<{ items: unknown[] }>(c, `select origen, destino, nota, usuario, bultos, items from public.v_traslados where numero = $1`, [numero])
      expect(v).toMatchObject({ origen: 'Alta Córdoba', destino: 'Liceo', nota: 'CAMIONETA', usuario: 'LORENZO', bultos: 6 })
      expect(v.items).toMatchObject([{ producto: 'TRAS FEFO', cantidad: 6 }])
      const movs = (await c.query(`select tipo::text, sum(cantidad)::int as n, sucursal from public.v_movimientos_stock where producto_id = $1 and tipo::text like 'traslado%' group by 1, 3 order by 1`, [prod])).rows
      expect(movs).toEqual([{ tipo: 'traslado_entrada', n: 6, sucursal: 'Liceo' }, { tipo: 'traslado_salida', n: -6, sucursal: 'Alta Córdoba' }])
    })
  })

  it('si un producto no alcanza, no se mueve nada', async () => {
    await como('lorenzo', async (c) => {
      const a = await preparar(c, 'Tras a')
      const b = await preparar(c, 'Tras b')
      await debeFallar(c, 'No alcanza el stock', TRASLADAR, t([{ producto_id: a, cantidad: 2 }, { producto_id: b, cantidad: 11 }]))
      expect(await stocks(c, a)).toEqual({ total: 15, ac: 10, liceo: 5 })
    })
  })

  it('un producto repetido se suma y va en los dos sentidos', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Tras repetido')
      await c.query(TRASLADAR, t([{ producto_id: prod, cantidad: 2 }, { producto_id: prod, cantidad: 1 }], { origen_id: LICEO, destino_id: AC }))
      expect(await stocks(c, prod)).toEqual({ total: 15, ac: 13, liceo: 2 })
    })
  })

  it('rechaza datos incompletos', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Tras mal')
      await debeFallar(c, 'distintos', TRASLADAR, t([{ producto_id: prod, cantidad: 1 }], { destino_id: AC }))
      await debeFallar(c, 'de dónde sale', TRASLADAR, t([{ producto_id: prod, cantidad: 1 }], { destino_id: null }))
      await debeFallar(c, 'al menos un producto', TRASLADAR, t([]))
      await debeFallar(c, 'mayor a cero', TRASLADAR, t([{ producto_id: prod, cantidad: -3 }]))
    })
  })

  it('solo traslada el superusuario; administración ve los suyos y ventas ninguno', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Tras permisos')
      await c.query(TRASLADAR, t([{ producto_id: prod, cantidad: 1 }]))
      for (const u of ['lorena', 'encargada'] as const) {
        await cambiarUsuario(c, u)
        await debeFallar(c, 'no tenés permiso', TRASLADAR, t([{ producto_id: prod, cantidad: 1 }]))
        expect((await c.query(`select * from public.v_traslados`)).rowCount).toBe(1)
      }
      await cambiarUsuario(c, 'cami')
      await debeFallar(c, 'no tenés permiso', TRASLADAR, t([{ producto_id: prod, cantidad: 1 }]))
      expect((await c.query(`select * from public.v_traslados`)).rowCount).toBe(0)
      await debeFallar(c, 'permission denied', `delete from public.traslados`)
    })
  })
})

describe('cada usuario en su sucursal', () => {
  it('no ve ventas, gastos, compras, lotes, movimientos ni caja de la otra', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc privado')
      const cat = (await uno<{ id: string }>(c, `insert into public.gasto_categorias (nombre) values ('Suc gasto') returning id`)).id
      for (const s of [AC, LICEO]) {
        await c.query(`select public.abrir_caja(1000, $1)`, [s])
        await vender(c, prod, 1, { sucursal_id: s })
        await c.query(`insert into public.gastos (monto, categoria_id, medio_pago, sucursal_id) values (500, $1, 'efectivo', $2)`, [cat, s])
      }
      const VISTAS = ['v_ventas', 'v_gastos', 'v_compras', 'v_movimientos_stock', 'v_cajas', 'v_caja_movimientos', 'v_ventas_por_dia', 'lotes']
      const ver = async (v: string) => (await c.query(`select distinct x.sucursal_id from public.${v === 'v_caja_movimientos' ? 'caja_movimientos' : v} x`)).rows.map((r) => r.sucursal_id).sort()
      for (const v of VISTAS) expect([v, await ver(v)]).toEqual([v, [LICEO, AC].sort()])
      await cambiarUsuario(c, 'lorena')
      for (const v of VISTAS) expect([v, await ver(v)]).toEqual([v, [AC]])
      await cambiarUsuario(c, 'encargada')
      for (const v of VISTAS) expect([v, await ver(v)]).toEqual([v, [LICEO]])
      expect((await c.query(`select * from public.venta_items`)).rowCount).toBe(1)
      expect((await c.query(`select * from public.compra_items`)).rowCount).toBe(1)
      // El stock de la otra sí se ve: lo pidió Lorenzo.
      expect(await stocks(c, prod)).toEqual({ total: 13, ac: 9, liceo: 4 })
      await cambiarUsuario(c, 'cami')
      for (const v of ['v_ventas', 'v_cajas', 'v_caja_movimientos']) expect([v, await ver(v)]).toEqual([v, [LICEO]])
      for (const v of ['v_gastos', 'v_compras', 'v_movimientos_stock', 'lotes']) expect([v, await ver(v)]).toEqual([v, []])
    })
  })

  it('no opera en la otra, ni anula ni corrige sus ventas, ni cierra su caja', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc ajena')
      const ajena = await vender(c, prod, 1, { sucursal_id: LICEO })
      const caja = (await uno<{ id: string }>(c, `select public.abrir_caja(0, $1) as id`, [LICEO])).id
      const cat = (await uno<{ id: string }>(c, `insert into public.gasto_categorias (nombre) values ('Suc gasto 2') returning id`)).id
      await cambiarUsuario(c, 'lorena')
      const otra = 'otra sucursal'
      await debeFallar(c, otra, VENDER, venta(prod, 1, { sucursal_id: LICEO }))
      await debeFallar(c, otra, `select public.ajustar_stock($1, 1, 'conteo', '', null, null, $2)`, [prod, LICEO])
      await debeFallar(c, otra, `select public.abrir_caja(0, $1)`, [LICEO])
      await debeFallar(c, otra, `select public.movimiento_caja('entrada', 10, 'x', $1)`, [LICEO])
      await debeFallar(c, otra, `select public.cerrar_caja($1, 0, '')`, [caja])
      await debeFallar(c, otra, `select public.anular_venta($1, 'x')`, [ajena])
      await debeFallar(c, otra, `select public.corregir_forma_pago($1, 'transferencia', 'x')`, [ajena])
      await debeFallar(c, otra, `insert into public.gastos (monto, categoria_id, medio_pago, sucursal_id) values (1, $1, 'efectivo', $2)`, [cat, LICEO])
      // El gasto sin sucursal queda en la propia.
      expect((await uno(c, `insert into public.gastos (monto, categoria_id, medio_pago) values (1, $1, 'efectivo') returning sucursal_id`, [cat])).sucursal_id).toBe(AC)
    })
  })

  it('nadie se cambia de sucursal; el superusuario sí mueve a otros', async () => {
    const MOVER = `update public.perfiles set sucursal_id = $2 where id = $1`
    await como('cami', (c) => debeFallar(c, 'row-level security', MOVER, [USUARIOS.cami, AC]))
    await como('encargada', async (c) => {
      await debeFallar(c, 'permission denied', `insert into public.sucursales (nombre) values ('Otra')`)
      expect((await c.query(`update public.sucursales set direccion = 'x'`)).rowCount).toBe(0)
      await debeFallar(c, 'permission denied', `update public.stock_sucursal set stock_actual = 99`)
    })
    await como('lorenzo', async (c) => {
      expect((await c.query(MOVER, [USUARIOS.cami, AC])).rowCount).toBe(1)
      await c.query(`update public.perfiles set rol = 'superusuario' where id = $1`, [USUARIOS.cami])
      expect((await uno(c, `select sucursal_id from public.perfiles where id = $1`, [USUARIOS.cami])).sucursal_id).toBeNull()
      await c.query(`update public.perfiles set rol = 'reparto' where id = $1`, [USUARIOS.cami])
      expect((await uno(c, `select sucursal_id from public.perfiles where id = $1`, [USUARIOS.cami])).sucursal_id).toBe(AC)
    })
  })

  it('un usuario desactivado no ve ni opera nada', async () => {
    await como('inactivo', async (c) => {
      for (const v of ['v_ventas', 'sucursales', 'stock_sucursal', 'v_traslados']) expect((await c.query(`select * from public.${v}`)).rowCount).toBe(0)
    })
  })

  it('el alta de un usuario toma la sucursal indicada y falla si no existe', async () => {
    await como('servidor', async (c) => {
      expect((await uno(c, `select sucursal_id from public.perfiles where id = $1`, [USUARIOS.cami])).sucursal_id).toBe(LICEO)
      expect((await uno(c, `select sucursal_id from public.perfiles where id = $1`, [USUARIOS.thiago])).sucursal_id).toBe(AC)
      await debeFallar(c, 'no existe', `insert into auth.users (email, raw_app_meta_data) values ('x@pruebas.local', '{"rol":"reparto","sucursal":"Marte"}')`)
    })
  })
})

describe('caja y cuentas corrientes', () => {
  it('cada sucursal tiene su caja y cada movimiento cae en la suya', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc caja')
      const ac = (await uno<{ id: string }>(c, `select public.abrir_caja(100) as id`)).id
      const li = (await uno<{ id: string }>(c, `select public.abrir_caja(200, $1) as id`, [LICEO])).id
      await debeFallar(c, 'ya hay una caja abierta', `select public.abrir_caja(0, $1)`, [LICEO])
      await cambiarUsuario(c, 'cami')
      const v = await vender(c, prod, 1)
      const esperado = async (id: string) => (await uno<{ n: number }>(c, `select esperado::int as n from public.v_cajas where id = $1`, [id])).n
      await cambiarUsuario(c, 'lorenzo')
      expect([await esperado(ac), await esperado(li)]).toEqual([100, 2200])
      // Lorenzo la anula parado en cualquier lado: la plata sale de la caja de Liceo.
      await c.query(`select public.anular_venta($1, 'x')`, [v])
      expect([await esperado(ac), await esperado(li)]).toEqual([100, 200])
      await c.query(`select public.cerrar_caja($1, 200, '')`, [li])
      expect((await c.query(`select sucursal_id, efectivo_contado::int as n from public.v_caja_apertura`)).rows).toEqual([{ sucursal_id: LICEO, n: 200 }])
      expect((await c.query(`select id from public.v_cajas where cerrada_en is null`)).rows).toEqual([{ id: ac }])
    })
  })

  it('la cuenta corriente es una sola y cada pago dice qué sucursal lo cobró', async () => {
    await como('lorenzo', async (c) => {
      const prod = await preparar(c, 'Suc cc')
      await c.query(`select public.abrir_caja(0)`)
      const li = (await uno<{ id: string }>(c, `select public.abrir_caja(0, $1) as id`, [LICEO])).id
      const cli = (await uno<{ id: string }>(c, `insert into public.clientes (nombre, cuenta_corriente) values ('Cliente de las dos', true) returning id`)).id
      await cambiarUsuario(c, 'thiago')
      await vender(c, prod, 2, { cliente_id: cli, forma_pago: 'cuenta_corriente' })
      await cambiarUsuario(c, 'cami')
      expect((await uno(c, `select saldo::int as n from public.v_clientes where id = $1`, [cli])).n).toBe(4000)
      await c.query(`select public.registrar_pago($1, 1500, 'efectivo')`, [cli])
      await debeFallar(c, 'otra sucursal', `select public.registrar_pago($1, 1, 'efectivo', '', $2)`, [cli, AC])
      const movs = (await c.query(`select tipo, importe::int, sucursal from public.v_cc_movimientos where cliente_id = $1 order by id`, [cli])).rows
      expect(movs).toEqual([{ tipo: 'venta', importe: 4000, sucursal: 'Alta Córdoba' }, { tipo: 'pago', importe: -1500, sucursal: 'Liceo' }])
      expect((await uno(c, `select cobros::int as n from public.v_cajas where id = $1`, [li])).n).toBe(1500)
    })
  })
})

describe('informes', () => {
  it('balance por sucursal y consolidado', async () => {
    await como('lorenzo', async (c) => {
      const hoy = (await uno<{ d: string }>(c, `select public.hoy_ar()::text as d`)).d
      const suma = async (s: string | null) => (await uno<{ ventas: number; costo: number; gastos: number; resultado: number }>(c, `select ventas::int, costo::int, gastos::int, resultado::int from public.balance($1, $1, $2)`, [hoy, s]))
      const antes = { ac: await suma(AC), todas: await suma(null) }
      const prod = await preparar(c, 'Suc balance')
      const cat = (await uno<{ id: string }>(c, `insert into public.gasto_categorias (nombre) values ('Suc gasto 3') returning id`)).id
      await vender(c, prod, 3)
      await vender(c, prod, 1, { sucursal_id: LICEO })
      await c.query(`insert into public.gastos (monto, categoria_id, medio_pago, sucursal_id) values (300, $1, 'efectivo', $2)`, [cat, LICEO])
      const ac = await suma(AC)
      const li = await suma(LICEO)
      const todas = await suma(null)
      expect(ac.ventas - antes.ac.ventas).toBe(6000)
      expect(li).toEqual({ ventas: 2000, costo: 1000, gastos: 300, resultado: 700 })
      expect(todas.resultado - antes.todas.resultado).toBe(3000 + 700)
      expect(todas).toEqual({ ventas: ac.ventas + li.ventas, costo: ac.costo + li.costo, gastos: ac.gastos + li.gastos, resultado: ac.resultado + li.resultado })

      const MAS = `select cantidad::int, stock_actual from public.productos_mas_vendidos($1, $1, 50, $2) where producto_id = $3`
      expect(await uno(c, MAS, [hoy, LICEO, prod])).toEqual({ cantidad: 1, stock_actual: 4 })
      expect(await uno(c, MAS, [hoy, null, prod])).toEqual({ cantidad: 4, stock_actual: 11 })
      // Quien no es superusuario recibe solo lo suyo aunque pida otra, y ningún balance.
      await cambiarUsuario(c, 'lorena')
      expect(await uno(c, MAS, [hoy, null, prod])).toEqual({ cantidad: 3, stock_actual: 7 })
      expect((await c.query(MAS, [hoy, LICEO, prod])).rows).toEqual([{ cantidad: 3, stock_actual: 7 }])
      expect((await c.query(`select * from public.balance($1, $1, $2)`, [hoy, AC])).rowCount).toBe(0)
      expect((await uno(c, `select sum(ventas)::int as n from public.ventas_por_categoria($1, $1, $2)`, [hoy, LICEO])).n).toBe(ac.ventas)
    })
  })
})
