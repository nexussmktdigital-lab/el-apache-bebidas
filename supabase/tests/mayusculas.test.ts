import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { como } from './_db'

describe('todo lo que se escribe se guarda en mayúsculas', () => {
  it('convierte tildes y ñ', async () => {
    await como('lorenzo', async (c) => {
      const r = await c.query(`select public.mayus('ñandú, café y pingüino à la carte') as t`)
      expect(r.rows[0].t).toBe('ÑANDÚ, CAFÉ Y PINGÜINO À LA CARTE')
    })
  })

  it('fichas: clientes, productos, proveedores, categorías y marcas', async () => {
    await como('lorenzo', async (c) => {
      const cl = await c.query(
        `insert into public.clientes (nombre, direccion, zona, notas, telefono) values ('kiosco ñandú', 'av. núñez 123', 'alta córdoba', 'pide los martes', '351 555') returning nombre, direccion, zona, notas, telefono`,
      )
      expect(cl.rows[0]).toEqual({ nombre: 'KIOSCO ÑANDÚ', direccion: 'AV. NÚÑEZ 123', zona: 'ALTA CÓRDOBA', notas: 'PIDE LOS MARTES', telefono: '351 555' })

      const cat = (await c.query(`insert into public.categorias (nombre) values ('vinos') returning id, nombre`)).rows[0]
      expect(cat.nombre).toBe('VINOS')
      const marca = (await c.query(`insert into public.marcas (nombre) values ('trapiche') returning nombre`)).rows[0]
      expect(marca.nombre).toBe('TRAPICHE')
      const prov = (await c.query(`insert into public.proveedores (nombre, contacto) values ('distri sur', 'josé') returning nombre, contacto`)).rows[0]
      expect(prov).toEqual({ nombre: 'DISTRI SUR', contacto: 'JOSÉ' })

      const id = (await c.query(`select public.guardar_producto($1::jsonb) as id`, [JSON.stringify({ nombre: 'malbec reserva 750', codigo: 'mal750', categoria_id: cat.id, costo_actual: 1000, margen_pct: 30 })])).rows[0].id
      const p = (await c.query(`select nombre, codigo from public.productos where id = $1`, [id])).rows[0]
      expect(p).toEqual({ nombre: 'MALBEC RESERVA 750', codigo: 'MAL750' })

      // Al editar, también.
      const ed = await c.query(`update public.clientes set notas = 'ahora los jueves' where nombre = 'KIOSCO ÑANDÚ' returning notas`)
      expect(ed.rows[0].notas).toBe('AHORA LOS JUEVES')
    })
  })

  it('no hay dos clientes iguales aunque uno se escriba en minúsculas', async () => {
    await como('lorenzo', async (c) => {
      await c.query(`insert into public.clientes (nombre) values ('almacén don pepe')`)
      await expect(c.query(`insert into public.clientes (nombre) values ('ALMACÉN DON PEPE')`)).rejects.toThrow()
    })
  })

  it('la migración pasa a mayúsculas lo que ya estaba cargado', async () => {
    const sql = readFileSync(new URL('../migrations/20261214000010_mayusculas.sql', import.meta.url), 'utf8')
    const updates = sql.slice(sql.indexOf('-- Lo ya cargado')).split(';').map((s) => s.replace(/^--.*$/gm, '').trim()).filter((s) => s.startsWith('update'))
    expect(updates).toHaveLength(7)

    await como('servidor', async (c) => {
      // Datos "de antes": se cargan sin los disparadores nuevos.
      for (const t of ['clientes', 'productos', 'proveedores', 'categorias', 'perfiles']) await c.query(`alter table public.${t} disable trigger ${t}_mayusculas`)
      await c.query(`insert into public.clientes (nombre, zona) values ('viejo cliente', 'liceo')`)
      await c.query(`insert into public.categorias (nombre) values ('vieja categoría')`)
      await c.query(`insert into public.proveedores (nombre, contacto) values ('viejo proveedor', 'ana')`)
      await c.query(`insert into public.productos (nombre, codigo) values ('viejo producto', 'abc1')`)
      await c.query(`update public.perfiles set nombre = 'lorenzo' where nombre = 'LORENZO'`)
      for (const t of ['clientes', 'productos', 'proveedores', 'categorias', 'perfiles']) await c.query(`alter table public.${t} enable trigger ${t}_mayusculas`)

      for (const u of updates) await c.query(u)

      expect((await c.query(`select nombre, zona from public.clientes where nombre like 'VIEJO%'`)).rows).toEqual([{ nombre: 'VIEJO CLIENTE', zona: 'LICEO' }])
      expect((await c.query(`select count(*)::int as n from public.categorias where nombre = 'VIEJA CATEGORÍA'`)).rows[0].n).toBe(1)
      expect((await c.query(`select contacto from public.proveedores where nombre = 'VIEJO PROVEEDOR'`)).rows[0].contacto).toBe('ANA')
      expect((await c.query(`select codigo from public.productos where nombre = 'VIEJO PRODUCTO'`)).rows[0].codigo).toBe('ABC1')
      expect((await c.query(`select count(*)::int as n from public.perfiles where nombre = 'LORENZO'`)).rows[0].n).toBe(1)
      // Cada cambio queda en la auditoría.
      expect((await c.query(`select count(*)::int as n from public.auditoria where tabla = 'clientes' and despues ->> 'nombre' = 'VIEJO CLIENTE' and accion = 'update'`)).rows[0].n).toBe(1)
    })
  })

  it('la configuración del negocio queda como se escribió', async () => {
    await como('lorenzo', async (c) => {
      const r = await c.query(`update public.configuracion set nombre_negocio = 'El Apache Bebidas' returning nombre_negocio`)
      expect(r.rows[0].nombre_negocio).toBe('El Apache Bebidas')
    })
  })
})
