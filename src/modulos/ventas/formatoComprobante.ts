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

/** Ancho del rollo para el que está armado el ticket. */
export const ANCHO_TICKET_MM = 80

/**
 * Tamaño de página para imprimir un ticket, a partir del alto que mide en pantalla (en píxeles CSS).
 * Las impresoras de rollo traen cargado un papel de varios metros (80 x 3276 mm): si el largo lo
 * pone la impresora, el ticket sale con todo ese papel en blanco. Por eso la página mide lo que
 * mide el ticket, con un par de milímetros de aire para que el redondeo no lo parta en dos.
 * Si no se pudo medir, el largo queda a cargo de la impresora.
 */
export function paginaTicket(altoPx: number): string {
  if (!Number.isFinite(altoPx) || altoPx <= 0) return '@page { size: auto; margin: 0; }'
  const altoMm = Math.max(40, Math.ceil((altoPx * 25.4) / 96) + 2)
  return `@page { size: ${ANCHO_TICKET_MM}mm ${altoMm}mm; margin: 0; }`
}

export function guardarFormato(formato: FormatoComprobante, almacen: Almacen | null = almacenDelEquipo()): void {
  try {
    almacen?.setItem(CLAVE, formato)
  } catch {
    // Navegación privada o almacenamiento lleno: se usa igual, solo que no se recuerda.
  }
}
