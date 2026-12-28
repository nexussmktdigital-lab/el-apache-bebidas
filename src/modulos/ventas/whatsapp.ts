import { fecha, fechaHora, pesos } from '@/lib/formato'
import type { Configuracion, VentaItem, VentaVista } from '@/tipos/supabase'
import { pagoEnComprobante } from './pago'

type DatosVenta = Pick<VentaVista, 'numero' | 'fecha' | 'cliente' | 'forma_pago' | 'vence_el' | 'total' | 'nota'> &
  Partial<Pick<VentaVista, 'ajuste' | 'pago_efectivo' | 'pago_transferencia' | 'pago_cuenta_corriente'>>
type DatosItem = Pick<VentaItem, 'descripcion' | 'unidad' | 'cantidad' | 'precio_unitario' | 'subtotal'>
type DatosNegocio = Pick<Configuracion, 'nombre_negocio' | 'leyenda_comprobante' | 'pie_comprobante'>

/** El comprobante de una venta (con el nombre que le toca) como texto de WhatsApp (los *asteriscos* son negrita). */
export function mensajeComprobante(v: DatosVenta, items: DatosItem[], c: DatosNegocio): string {
  const renglones = items.map(
    (i) => `• ${i.cantidad} x ${i.descripcion}${i.unidad ? ` (${i.unidad})` : ''} a ${pesos(i.precio_unitario)}: ${pesos(i.subtotal ?? i.cantidad * i.precio_unitario)}`,
  )
  const bloques = [
    [`*${c.nombre_negocio}*`, `Comprobante N.º ${String(v.numero).padStart(6, '0')}`, fechaHora(v.fecha), v.cliente && `Cliente: ${v.cliente}`],
    renglones,
    [
      // Total puesto a mano: se ve la suma de los productos y el descuento o el recargo.
      v.ajuste ? `Subtotal: ${pesos(v.total - v.ajuste)}` : '',
      v.ajuste ? `${v.ajuste < 0 ? 'Descuento: −' : 'Recargo: +'} ${pesos(Math.abs(v.ajuste))}` : '',
      `*Total: ${pesos(v.total)}*`, `Forma de pago: ${pagoEnComprobante(v)}`, v.vence_el && `Vence el ${fecha(v.vence_el)}`,
    ],
    [v.nota && `Nota: ${v.nota}`],
    [c.pie_comprobante, c.leyenda_comprobante],
  ]
  return bloques
    .map((b) => b.filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n\n')
}
