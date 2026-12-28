import { aPesos, pesos } from '@/lib/formato'
import { FORMAS_COBRO, NOMBRE_FORMA_PAGO, type FormaCobro, type FormaPago } from '@/tipos/supabase'

/** Cómo figura la forma de pago en el comprobante y en el mensaje de WhatsApp. */
export function formaEnComprobante(f: FormaPago): string {
  return f === 'a_definir' ? 'A definir en la entrega' : NOMBRE_FORMA_PAGO[f]
}

/** "1 venta con el pago a definir" o "3 ventas con el pago a definir". */
export function textoADefinir(cantidad: number): string {
  return `${cantidad} ${cantidad === 1 ? 'venta' : 'ventas'} con el pago a definir`
}

/** Lo que se le avisa a quien carga el pago: a dónde va a parar la plata. */
export function destinoDelPago(f: FormaPago, cajaCerrada: boolean): string {
  if (f === 'efectivo') return cajaCerrada ? 'La caja está cerrada: el efectivo se suma a lo que propone la próxima apertura.' : 'Entra en efectivo a la caja abierta.'
  if (f === 'transferencia') return 'Queda anotada como transferencia: no pasa por el cajón.'
  if (f === 'cuenta_corriente') return 'Se suma a la cuenta corriente del cliente. El plazo corre desde el día de la venta.'
  if (f === 'combinado') return 'Cada parte va a su lugar: el efectivo a la caja, la transferencia aparte y la cuenta corriente a la deuda del cliente.'
  return 'Todavía no entra en la caja ni en la cuenta corriente.'
}

/**
 * Vuelto de un cobro en efectivo. `pagaCon` es lo que entrega el cliente.
 * Sin importe escrito, o con la venta en cero, no hay nada que decir.
 */
export function calcularVuelto(total: number, pagaCon: number | null): { tipo: 'vuelto' | 'justo' | 'falta'; importe: number } | null {
  if (pagaCon == null || pagaCon <= 0 || total <= 0) return null
  if (pagaCon === total) return { tipo: 'justo', importe: 0 }
  return pagaCon > total ? { tipo: 'vuelto', importe: pagaCon - total } : { tipo: 'falta', importe: total - pagaCon }
}

// ---- Pago combinado ----

/** Cuánto se paga con cada medio. */
export type Pagos = Record<FormaCobro, number>
/** Lo que se va escribiendo en cada importe de un pago combinado (solo dígitos). */
export type TextosCombinado = Record<FormaCobro, string>
export const COMBINADO_VACIO: TextosCombinado = { efectivo: '', transferencia: '', cuenta_corriente: '' }

type VentaPagada = { forma_pago: FormaPago; total: number; pago_efectivo?: number | null; pago_transferencia?: number | null; pago_cuenta_corriente?: number | null }

/** Cuánto de una venta se pagó con cada medio. Si faltan los importes, el medio de la venta lleva el total. */
export function pagosDeVenta(v: VentaPagada): Pagos {
  const de = (medio: FormaCobro, guardado: number | null | undefined) => guardado ?? (v.forma_pago === medio ? v.total : 0)
  return { efectivo: de('efectivo', v.pago_efectivo), transferencia: de('transferencia', v.pago_transferencia), cuenta_corriente: de('cuenta_corriente', v.pago_cuenta_corriente) }
}

/** "Efectivo $ 10.000 + Transferencia $ 20.000": solo los medios que llevan plata. */
export function textoPagos(pagos: Pagos): string {
  return FORMAS_COBRO.filter((m) => pagos[m] > 0).map((m) => `${NOMBRE_FORMA_PAGO[m]} ${pesos(pagos[m])}`).join(' + ')
}

/** Cómo figura el pago en el comprobante, el ticket y WhatsApp: en un combinado, cada medio con su importe. */
export function pagoEnComprobante(v: VentaPagada): string {
  if (v.forma_pago !== 'combinado') return formaEnComprobante(v.forma_pago)
  return textoPagos(pagosDeVenta(v)) || NOMBRE_FORMA_PAGO.combinado
}

/**
 * Lee los importes de un pago combinado y dice si se puede confirmar.
 * `resta`: lo que falta para llegar al total (negativo si se pasan).
 */
export function leerCombinado(textos: TextosCombinado, total: number): { pagos: Pagos; suma: number; resta: number; error: string | null } {
  const leer = (t: string) => Math.max(0, aPesos(t) ?? 0)
  const pagos: Pagos = { efectivo: leer(textos.efectivo), transferencia: leer(textos.transferencia), cuenta_corriente: leer(textos.cuenta_corriente) }
  const suma = pagos.efectivo + pagos.transferencia + pagos.cuenta_corriente
  const resta = total - suma
  const medios = FORMAS_COBRO.filter((m) => pagos[m] > 0).length
  let error: string | null = null
  if (suma === 0) error = 'Escribí cuánto paga con cada medio.'
  else if (resta > 0) error = `Faltan ${pesos(resta)} para llegar al total.`
  else if (resta < 0) error = `Los importes se pasan del total por ${pesos(-resta)}.`
  else if (medios < 2) error = 'Un pago combinado lleva al menos dos medios. Si paga todo de una sola forma, elegí esa forma.'
  return { pagos, suma, resta, error }
}

/** Le suma a un medio lo que falta para llegar al total. */
export function ponerElResto(textos: TextosCombinado, medio: FormaCobro, total: number): TextosCombinado {
  const { pagos, resta } = leerCombinado(textos, total)
  if (resta <= 0) return textos
  return { ...textos, [medio]: String(pagos[medio] + resta) }
}

/** Los importes de una venta, listos para corregirlos. */
export function textosDePagos(pagos: Pagos): TextosCombinado {
  const t = (n: number) => (n > 0 ? String(n) : '')
  return { efectivo: t(pagos.efectivo), transferencia: t(pagos.transferencia), cuenta_corriente: t(pagos.cuenta_corriente) }
}

/**
 * Cuánto entró por cada medio en una lista de ventas: lo combinado se reparte entre sus medios.
 * Las ventas "a definir" van aparte, porque todavía no entraron por ninguno. Las anuladas no cuentan.
 */
export function totalesPorMedio(ventas: Array<VentaPagada & { estado: string }>): Pagos & { a_definir: number } {
  const t = { efectivo: 0, transferencia: 0, cuenta_corriente: 0, a_definir: 0 }
  for (const v of ventas) {
    if (v.estado !== 'confirmada') continue
    if (v.forma_pago === 'a_definir') {
      t.a_definir += v.total
      continue
    }
    const p = pagosDeVenta(v)
    t.efectivo += p.efectivo
    t.transferencia += p.transferencia
    t.cuenta_corriente += p.cuenta_corriente
  }
  return t
}
