import { pesos } from '@/lib/formato'
import type { CajaApertura, CajaMovimientoVista } from '@/tipos/supabase'

type Movimiento = Pick<CajaMovimientoVista, 'origen' | 'importe' | 'motivo' | 'venta_numero' | 'cliente' | 'gasto_categoria' | 'gasto_pagado_a' | 'gasto_detalle'>

/** Qué fue cada movimiento, en una línea. */
export function describirMovimiento(m: Movimiento): string {
  const venta = `venta N.º ${String(m.venta_numero ?? '').padStart(6, '0')}`
  const unir = (...partes: (string | null)[]) => partes.filter(Boolean).join(' · ')
  switch (m.origen) {
    case 'venta':
      return unir(venta[0].toUpperCase() + venta.slice(1), m.cliente)
    case 'correccion':
      return unir(`Corrección de la forma de pago, ${venta}`, m.cliente)
    case 'anulacion':
      return unir(`Anulación, ${venta}`, m.cliente)
    case 'cobro':
      return unir('Cobro de cuenta corriente', m.cliente)
    case 'gasto':
      return unir('Gasto', m.gasto_categoria, m.gasto_pagado_a, m.gasto_detalle)
    case 'gasto_anulado':
      return unir('Gasto anulado', m.gasto_categoria, m.gasto_pagado_a)
    case 'entrada':
      return unir('Entra plata', m.motivo)
    case 'salida':
      return unir('Sale plata', m.motivo)
  }
}

/** "Sobran $ 500", "Faltan $ 1.000" o "Sin diferencia". */
export function textoDiferencia(d: number): string {
  if (d === 0) return 'Sin diferencia'
  return d > 0 ? `Sobran ${pesos(d)}` : `Faltan ${pesos(-d)}`
}

/** Con cuánto tendría que abrir: lo que quedó en el último cierre (contado menos retirado) más lo que se movió sin caja. Nulo si nunca se cerró una. */
export function efectivoPropuesto(a: CajaApertura | null | undefined): number | null {
  return a ? Math.max(0, a.efectivo_contado - (a.efectivo_retirado ?? 0) + a.sin_caja) : null
}
