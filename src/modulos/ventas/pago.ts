import { NOMBRE_FORMA_PAGO, type FormaPago } from '@/tipos/supabase'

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
