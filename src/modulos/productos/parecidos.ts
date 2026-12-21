import { normalizar } from '@/lib/buscar'

// Productos ya cargados que se parecen al nombre que se está escribiendo.
// Sirve para no cargar dos veces el mismo artículo con el nombre escrito distinto:
// "coca cola 1.5L" encuentra "COCA COLA 1,5 L" y "COCA-COLA 1,5L".

/** El nombre sin mayúsculas, tildes, espacios ni signos: "Coca-Cola 1,5 L" es "cocacola15l". */
export function claveNombre(s: string): string {
  return normalizar(s).replace(/[^a-z0-9]/g, '')
}

function palabras(s: string): string[] {
  return normalizar(s)
    .split(/\s+/)
    .map((p) => p.replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
}

type ConNombre = { id: string; nombre: string; activo: boolean }

export type Parecidos<T> = {
  /** Los primeros `max`, con el más parecido arriba. */
  lista: T[]
  /** Cuántos quedaron sin mostrar. */
  resto: number
  /** El que tiene el mismo nombre, si hay uno. */
  igual: T | null
}

export function productosParecidos<T extends ConNombre>(nombre: string, productos: T[], max = 6): Parecidos<T> {
  const clave = claveNombre(nombre)
  if (clave.length < 2) return { lista: [], resto: 0, igual: null }
  const escritas = palabras(nombre)

  const encontrados = productos
    .map((p) => ({ p, clave: claveNombre(p.nombre) }))
    .filter(
      (x) =>
        // Todo lo escrito está en el nombre cargado…
        escritas.every((w) => x.clave.includes(w)) ||
        // …o el nombre cargado entero está en lo escrito ("MONSTER MANGO" al escribir "monster mango 6x473").
        (x.clave.length >= 4 && palabras(x.p.nombre).every((w) => clave.includes(w))),
    )
    .sort((a, b) => {
      const orden = (x: typeof a) => (x.clave === clave ? 0 : 1) * 4 + (x.p.activo ? 0 : 1) * 2 + (x.clave.startsWith(clave) ? 0 : 1)
      return orden(a) - orden(b) || a.p.nombre.localeCompare(b.p.nombre, 'es')
    })

  const igual = encontrados.find((x) => x.clave === clave)?.p ?? null
  return { lista: encontrados.slice(0, max).map((x) => x.p), resto: Math.max(0, encontrados.length - max), igual }
}
