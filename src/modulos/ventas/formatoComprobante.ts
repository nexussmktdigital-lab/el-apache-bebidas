/**
 * En qué papel se imprime el comprobante: hoja A4 (dos copias por hoja) o ticket de rollo.
 * Se recuerda por equipo y no por usuario, porque depende de la impresora que tiene conectada.
 */
export type FormatoComprobante = 'hoja' | 'ticket'

export const NOMBRE_FORMATO: Record<FormatoComprobante, string> = { hoja: 'Hoja A4', ticket: 'Ticket' }

const CLAVE = 'apache-formato-comprobante'

type Almacen = Pick<Storage, 'getItem' | 'setItem'>

function almacenDelEquipo(): Almacen | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** Sin nada guardado, o si el navegador no deja guardar, es la hoja A4. */
export function leerFormato(almacen: Almacen | null = almacenDelEquipo()): FormatoComprobante {
  try {
    return almacen?.getItem(CLAVE) === 'ticket' ? 'ticket' : 'hoja'
  } catch {
    return 'hoja'
  }
}

export function guardarFormato(formato: FormatoComprobante, almacen: Almacen | null = almacenDelEquipo()): void {
  try {
    almacen?.setItem(CLAVE, formato)
  } catch {
    // Navegación privada o almacenamiento lleno: se usa igual, solo que no se recuerda.
  }
}
