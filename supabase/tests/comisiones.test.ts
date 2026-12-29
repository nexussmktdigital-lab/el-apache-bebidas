import { describe, it, expect } from 'vitest'
import type { Client } from 'pg'
import { cambiarUsuario, como, debeFallar, USUARIOS } from './_db'

const AC = 'a17a0000-0000-4000-8000-000000000001'
const LICEO = '11ce0000-0000-4000-8000-000000000002'

async function uno<T = Record<string, unknown>>(c: Client, sql: string, params: unknown[] = []): Promise<T> {
  return (await c.query(sql, params)).rows[0] as T
}

const GUARDAR = `select public.guardar_comision($1, $2)`
const guardar = (c: Client, usuario: string, pct: number | null) => c.query(GUARDAR, [usuario, pct])

type Fila = { usuario_id: string; nombre: string; activo: boolean; sucursal_id: string; sucursal: string; porcentaje: number | null; resultado: number; comision: number }
const LISTAR = `select usuario_id, nombre, activo, sucursal_id, sucursal, porcentaje::float8 as porcentaje, resultado::int as resultado, comision::int as comision from public.comisiones($1, $2)`
const listar = async (c: Client, desde: string, hasta: string) => (await c.query(LISTAR, [desde, hasta])).rows as Fila[]
const de = (filas: Fila[], usuario: string) => filas.find((f) => f.usuario_id === usuario)

/** Un gasto de la sucursal en un día de 2020, donde no hay nada más cargado. */
async function gastoViejo(c: Client, sucursal: string, monto: number) {
  const cat = (await uno<{ id: string }>(c, `insert into public.gasto_categorias (nombre) values ($1) returning id`, [`Com ${sucursal.slice(0, 4)} ${monto}`])).id
  await c.query(`insert into public.gastos (monto, categoria_id, medio_pago, sucursal_id, fecha) values ($1, $2, 'efectivo', $3, '2020-01-02')`, [monto, cat, sucursal])
}

/** Vende hoy en la sucursal un producto de costo 1000 a 2000: deja 1000 de ganancia por unidad. */
async function venderHoy(c: Client, sucursal: string, cantidad: number, nombre: string) {
  const prod = (await uno<{ id: string }>(c, `select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ nombre, costo_actual: 1000, margen_pct: 0, precio_manual: 2000 })])).id
  await c.query(`select public.registrar_compra($1::jsonb)`, [JSON.stringify({ sucursal_id: sucursal, items: [{ producto_id: prod, cantidad, costo_unitario: 1000 }] })])
  await c.query(`select public.confirmar_venta($1::jsonb)`, [JSON.stringify({ forma_pago: 'efectivo', sucursal_id: sucursal, items: [{ producto_id: prod, cantidad }] })])
}

describe('porcentaje de cada empleado', () => {
  it('cada uno el suyo: se pone, se cambia y se saca', async () => {
    await como('lorenzo', async (c) => {
      await guardar(c, USUARIOS.cami, 3)
      await guardar(c, USUARIOS.patricia, 1.25)
      const pct = async (u: string) => (await uno<{ p: number | null }>(c, `select (select porcentaje::float8 from public.comisiones where id = $1) as p`, [u])).p
      expect(await pct(USUARIOS.cami)).toBe(3)
      expect(await pct(USUARIOS.patricia)).toBe(1.25)
      expect(await pct(USUARIOS.thiago)).toBeNull()

      await guardar(c, USUARIOS.cami, 4.5)
      expect(await pct(USUARIOS.cami)).toBe(4.5)
      await guardar(c, USUARIOS.cami, 0)
      expect(await pct(USUARIOS.cami)).toBeNull()
      await guardar(c, USUARIOS.patricia, null)
      expect(await pct(USUARIOS.patricia)).toBeNull()
      // Sacar el que no tiene no falla.
      await guardar(c, USUARIOS.thiago, null)
    })
  })

  it('rechaza porcentajes fuera de rango, con más de dos decimales o para quien no corresponde', async () => {
    await como('lorenzo', async (c) => {
      await debeFallar(c, 'de 0 a 100', GUARDAR, [USUARIOS.cami, 100.01])
      await debeFallar(c, 'de 0 a 100', GUARDAR, [USUARIOS.cami, -1])
      await debeFallar(c, 'dos decimales', GUARDAR, [USUARIOS.cami, 2.555])
      await debeFallar(c, 'no lleva comisión', GUARDAR, [USUARIOS.lorenzo, 5])
      await debeFallar(c, 'no existe', GUARDAR, ['99999999-9999-4999-8999-999999999999', 5])
      await guardar(c, USUARIOS.cami, 100)
    })
  })

  it('queda en la auditoría', async () => {
    await como('lorenzo', async (c) => {
      await guardar(c, USUARIOS.cami, 3)
      await guardar(c, USUARIOS.cami, 5)
      await guardar(c, USUARIOS.cami, 0)
      const a = (await c.query(`select accion, (antes ->> 'porcentaje')::float8 as antes, (despues ->> 'porcentaje')::float8 as despues from public.auditoria where tabla = 'comisiones' and registro_id = $1 order by id`, [USUARIOS.cami])).rows
      expect(a).toEqual([
        { accion: 'insert', antes: null, despues: 3 },
        { accion: 'update', antes: 3, despues: 5 },
        { accion: 'delete', antes: 5, despues: null },
      ])
    })
  })
})

describe('comisión del período', () => {
  it('es el porcentaje de cada uno sobre el resultado de su sucursal', async () => {
    await como('lorenzo', async (c) => {
      const hoy = (await uno<{ d: string }>(c, `select public.hoy_ar()::text as d`)).d
      await venderHoy(c, AC, 7, 'Com prod AC')
      await venderHoy(c, LICEO, 3, 'Com prod Liceo')
      await guardar(c, USUARIOS.cami, 3)
      await guardar(c, USUARIOS.encargada, 0.5)
      await guardar(c, USUARIOS.patricia, 2.5)

      const resultado = async (s: string) => (await uno<{ n: number }>(c, `select coalesce(sum(resultado), 0)::int as n from public.balance($1, $1, $2)`, [hoy, s])).n
      const ac = await resultado(AC)
      const liceo = await resultado(LICEO)
      expect(ac).toBeGreaterThanOrEqual(7000)
      expect(liceo).toBeGreaterThanOrEqual(3000)

      const filas = await listar(c, hoy, hoy)
      expect(de(filas, USUARIOS.cami)).toMatchObject({ sucursal_id: LICEO, sucursal: 'Liceo', porcentaje: 3, resultado: liceo, comision: Math.round((liceo * 3) / 100) })
      expect(de(filas, USUARIOS.encargada)).toMatchObject({ sucursal_id: LICEO, porcentaje: 0.5, resultado: liceo, comision: Math.round((liceo * 0.5) / 100) })
      expect(de(filas, USUARIOS.patricia)).toMatchObject({ sucursal_id: AC, porcentaje: 2.5, resultado: ac, comision: Math.round((ac * 2.5) / 100) })
      // Sin porcentaje aparece igual, para poder ponérselo, y no cobra nada.
      expect(de(filas, USUARIOS.thiago)).toMatchObject({ sucursal_id: AC, porcentaje: null, resultado: ac, comision: 0 })
      // El superusuario no está en la lista.
      expect(de(filas, USUARIOS.lorenzo)).toBeUndefined()
    })
  })

  it('descuenta los gastos, redondea al peso y no da comisión si la sucursal perdió', async () => {
    await como('lorenzo', async (c) => {
      await guardar(c, USUARIOS.cami, 2.5)
      await guardar(c, USUARIOS.patricia, 10)
      await gastoViejo(c, LICEO, 5000)
      const perdio = await listar(c, '2020-01-01', '2020-01-03')
      expect(de(perdio, USUARIOS.cami)).toMatchObject({ resultado: -5000, comision: 0 })
      // El gasto de Liceo no toca a Alta Córdoba.
      expect(de(perdio, USUARIOS.patricia)).toMatchObject({ resultado: 0, comision: 0 })

      // 2,5 % de 700 son 17,5: se redondea a 18.
      const hoy = (await uno<{ d: string }>(c, `select public.hoy_ar()::text as d`)).d
      const antes = de(await listar(c, hoy, hoy), USUARIOS.cami)!.resultado
      await venderHoy(c, LICEO, 1, 'Com prod redondeo')
      const cat = (await uno<{ id: string }>(c, `insert into public.gasto_categorias (nombre) values ('Com gasto hoy') returning id`)).id
      await c.query(`insert into public.gastos (monto, categoria_id, medio_pago, sucursal_id) values (300, $1, 'efectivo', $2)`, [cat, LICEO])
      const ahora = de(await listar(c, hoy, hoy), USUARIOS.cami)!
      expect(ahora.resultado - antes).toBe(700)
      expect(ahora.comision).toBe(Math.max(0, Math.round((ahora.resultado * 2.5) / 100)))
      await guardar(c, USUARIOS.cami, 100)
      expect(de(await listar(c, hoy, hoy), USUARIOS.cami)!.comision).toBe(Math.max(0, ahora.resultado))
    })
  })

  it('lista a los activos, y a un inactivo solo si le quedó porcentaje', async () => {
    await como('lorenzo', async (c) => {
      const antes = await listar(c, '2020-01-01', '2020-01-01')
      expect(de(antes, USUARIOS.inactivo)).toBeUndefined()
      expect(antes.every((f) => f.activo)).toBe(true)
      await guardar(c, USUARIOS.inactivo, 2)
      expect(de(await listar(c, '2020-01-01', '2020-01-01'), USUARIOS.inactivo)).toMatchObject({ activo: false, porcentaje: 2 })
    })
  })

  it('un rango al revés o de más de 400 días no devuelve nada', async () => {
    await como('lorenzo', async (c) => {
      expect(await listar(c, '2020-02-01', '2020-01-01')).toEqual([])
      expect(await listar(c, '2020-01-01', '2021-06-01')).toEqual([])
      expect((await listar(c, '2020-01-01', '2020-12-31')).length).toBeGreaterThan(0)
    })
  })
})

describe('solo el superusuario', () => {
  it('nadie más ve los porcentajes ni los importes, ni los puede tocar', async () => {
    await como('lorenzo', async (c) => {
      await guardar(c, USUARIOS.cami, 3)
      await guardar(c, USUARIOS.thiago, 2)
      expect((await c.query(`select * from public.comisiones`)).rowCount).toBe(2)

      for (const quien of ['thiago', 'lorena', 'patricia', 'cami', 'encargada', 'inactivo'] as const) {
        await cambiarUsuario(c, quien)
        // Ni siquiera el propio.
        expect((await c.query(`select * from public.comisiones`)).rowCount).toBe(0)
        expect(await listar(c, '2020-01-01', '2020-01-03')).toEqual([])
        await debeFallar(c, 'Solo el superusuario', GUARDAR, [USUARIOS[quien], 50])
        await debeFallar(c, 'permission denied', `insert into public.comisiones (id, porcentaje) values ($1, 50)`, [USUARIOS.patricia])
        await debeFallar(c, 'permission denied', `update public.comisiones set porcentaje = 50`)
        await debeFallar(c, 'permission denied', `delete from public.comisiones`)
        expect((await c.query(`select * from public.auditoria where tabla = 'comisiones'`)).rowCount).toBe(0)
      }

      // El superusuario tampoco escribe la tabla a mano: va por guardar_comision.
      await cambiarUsuario(c, 'lorenzo')
      await debeFallar(c, 'permission denied', `update public.comisiones set porcentaje = 50`)
      expect((await c.query(`select porcentaje::float8 as p from public.comisiones order by porcentaje`)).rows).toEqual([{ p: 2 }, { p: 3 }])
    })
  })

  it('sin sesión no se llega a nada', async () => {
    await como('anon', async (c) => {
      await debeFallar(c, 'permission denied', `select * from public.comisiones`)
      await debeFallar(c, 'permission denied', `select * from public.comisiones('2020-01-01', '2020-01-03')`)
      await debeFallar(c, 'permission denied', GUARDAR, [USUARIOS.cami, 5])
    })
  })
})
