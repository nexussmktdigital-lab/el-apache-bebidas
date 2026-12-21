// Ventas agrupadas por día, para la lista de la pantalla de ventas.

export type ResumenDia = { dia: string; cantidad: number; total: number }

/**
 * Un renglón por cada día que tuvo ventas, del más nuevo al más viejo.
 * Cuenta y suma solo las confirmadas; un día con todas las ventas anuladas queda en cero.
 */
export function resumenPorDia(ventas: { dia: string; estado: string; total: number }[]): ResumenDia[] {
  const dias = new Map<string, ResumenDia>()
  for (const v of ventas) {
    const d = dias.get(v.dia) ?? { dia: v.dia, cantidad: 0, total: 0 }
    if (v.estado === 'confirmada') {
      d.cantidad += 1
      d.total += v.total
    }
    dias.set(v.dia, d)
  }
  return [...dias.values()].sort((a, b) => (a.dia < b.dia ? 1 : -1))
}

const CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

function partes(iso: string): { semana: number; d: number; m: number; y: number } | null {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return null
  return { semana: new Date(Date.UTC(y, m - 1, d)).getUTCDay(), d, m, y }
}

/** "2026-12-19" → "sáb 19/12" */
export function diaCorto(iso: string): string {
  const p = partes(iso)
  return p ? `${CORTOS[p.semana]} ${p.d}/${p.m}` : iso
}

/** "2026-12-19" → "sábado 19/12/2026" */
export function diaLargo(iso: string): string {
  const p = partes(iso)
  return p ? `${LARGOS[p.semana]} ${p.d}/${p.m}/${p.y}` : iso
}
