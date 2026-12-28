import { describe, it, expect } from 'vitest'
import { mensajeComprobante } from './whatsapp'

const negocio = { nombre_negocio: 'El Apache Bebidas', leyenda_comprobante: 'Comprobante interno. No válido como factura.', pie_comprobante: '' }
const items = [
  { descripcion: 'Coca Cola 500 ML', unidad: 'pack x12', cantidad: 2, precio_unitario: 18800, subtotal: 37600 },
  { descripcion: 'Hielo', unidad: '', cantidad: 1, precio_unitario: 1500, subtotal: null },
]

describe('comprobante por WhatsApp', () => {
  it('arma el texto completo de una venta en efectivo', () => {
    const v = { numero: 2, fecha: '2026-12-11T12:18:00Z', cliente: 'Kiosco El Trébol', forma_pago: 'efectivo' as const, vence_el: null, total: 39100, nota: '' }
    expect(mensajeComprobante(v, items, negocio)).toBe(
      [
        '*El Apache Bebidas*',
        'Comprobante N.º 000002',
        '11/12/2026, 09:18',
        'Cliente: Kiosco El Trébol',
        '',
        '• 2 x Coca Cola 500 ML (pack x12) a $ 18.800: $ 37.600',
        '• 1 x Hielo a $ 1.500: $ 1.500',
        '',
        '*Total: $ 39.100*',
        'Forma de pago: Efectivo',
        '',
        'Comprobante interno. No válido como factura.',
      ].join('\n'),
    )
  })
  it('una venta con el pago a definir lo dice, sin vencimiento', () => {
    const v = { numero: 5, fecha: '2026-12-21T12:18:00Z', cliente: 'Kiosco El Trébol', forma_pago: 'a_definir' as const, vence_el: null, total: 39100, nota: '' }
    const m = mensajeComprobante(v, items, negocio)
    expect(m).toContain('Forma de pago: A definir en la entrega')
    expect(m).not.toContain('Vence el')
  })
  it('un pago combinado dice cuánto fue con cada medio', () => {
    const v = { numero: 6, fecha: '2026-12-28T12:18:00Z', cliente: null, forma_pago: 'combinado' as const, vence_el: null, total: 39100, nota: '', pago_efectivo: 20000, pago_transferencia: 19100, pago_cuenta_corriente: 0 }
    expect(mensajeComprobante(v, items, negocio)).toContain('Forma de pago: Efectivo $ 20.000 + Transferencia $ 19.100')
  })
  it('suma vencimiento, nota y pie cuando los hay, y no inventa cliente', () => {
    const v = { numero: 3, fecha: '2026-12-11T12:18:00Z', cliente: null, forma_pago: 'cuenta_corriente' as const, vence_el: '2026-12-18', total: 39100, nota: 'Entregar a la mañana' }
    const m = mensajeComprobante(v, items, { ...negocio, pie_comprobante: 'Alias: prueba.alias' })
    expect(m).not.toContain('Cliente:')
    expect(m).toContain('Vence el 18/12/2026')
    expect(m).toContain('Nota: Entregar a la mañana')
    expect(m).toContain('Alias: prueba.alias')
  })
  it('con el total puesto a mano muestra el subtotal y el descuento o el recargo', () => {
    const v = { numero: 4, fecha: '2026-12-11T12:18:00Z', cliente: null, forma_pago: 'efectivo' as const, vence_el: null, total: 38000, nota: '', ajuste: -1100 }
    const m = mensajeComprobante(v, items, negocio)
    expect(m).toContain(['Subtotal: $ 39.100', 'Descuento: − $ 1.100', '*Total: $ 38.000*'].join('\n'))
    expect(mensajeComprobante({ ...v, total: 40000, ajuste: 900 }, items, negocio)).toContain('Recargo: + $ 900')
    expect(mensajeComprobante({ ...v, total: 39100, ajuste: 0 }, items, negocio)).not.toContain('Subtotal')
  })
})
