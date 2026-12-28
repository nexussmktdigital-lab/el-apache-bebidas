import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { TicketComprobante } from './TicketComprobante'
import type { DatosComprobante } from './HojaComprobante'

const base = {
  venta: { id: 'v1', numero: 42, fecha: '2026-12-28T12:30:00Z', estado: 'confirmada', cliente: null, forma_pago: 'efectivo', vence_el: null, usuario: 'CAMI FERRERO', total: 25000, ajuste: 0, nota: null },
  items: [
    { id: 'i1', descripcion: 'COCA COLA 6X2.25L', unidad: 'pack', cantidad: 2, precio_unitario: 10000, subtotal: 20000, producto: { marca: { nombre: 'COCA COLA' }, categoria: { nombre: 'GASEOSAS' } } },
    { id: 'i2', descripcion: 'HIELO 4KG', unidad: null, cantidad: 1, precio_unitario: 5000, subtotal: 5000, producto: null },
  ],
  conf: { nombre_negocio: 'El Apache Bebidas', comprobante_mostrar_datos: true, cuit: '20-11111111-1', leyenda_comprobante: 'Comprobante interno. No válido como factura.', pie_comprobante: 'Gracias por su compra' },
  cliente: null,
  sucursal: { id: 's2', nombre: 'Liceo', direccion: 'Av. Siempreviva 123', telefono: '351 555-0000' },
} as unknown as DatosComprobante

const ticket = (cambios: Partial<Record<keyof DatosComprobante, unknown>> = {}) => {
  const d = { ...base, ...cambios } as DatosComprobante
  // Se sacan las etiquetas y los comentarios que deja React entre textos, para leerlo como sale en el papel.
  return renderToStaticMarkup(<TicketComprobante {...d} />).replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '|').replace(/&nbsp;|\u00a0/g, ' ')
}

describe('ticket del comprobante', () => {
  it('lleva negocio, sucursal, número, renglones y total, sin imágenes', () => {
    const html = renderToStaticMarkup(<TicketComprobante {...base} />)
    expect(html).not.toContain('<img')
    const t = ticket()
    expect(t).toContain('El Apache Bebidas')
    expect(t).toContain('Sucursal Liceo')
    expect(t).toContain('N.º 000042')
    expect(t).toContain('Venta de mostrador')
    expect(t).toContain('COCA COLA 6X2.25L')
    expect(t).toMatch(/2 x \$ ?10\.000/)
    expect(t).toMatch(/TOTAL\|+\$ ?25\.000/)
    expect(t).toContain('Atendió: CAMI FERRERO')
    expect(t).toContain('Gracias por su compra')
  })
  it('sin los datos del negocio activados sale solo el nombre', () => {
    const t = ticket({ conf: { ...base.conf, comprobante_mostrar_datos: false } })
    expect(t).toContain('El Apache Bebidas')
    expect(t).not.toContain('Sucursal Liceo')
    expect(t).not.toContain('CUIT')
  })
  it('una venta solo de fideos Baguel sale a nombre de Fideos Baguel', () => {
    const fideo = { ...base.items[0], descripcion: 'FIDEOS BAGUEL TALLARIN', producto: { marca: { nombre: 'BAGUEL' }, categoria: { nombre: 'FIDEOS' } } }
    const t = ticket({ items: [fideo] })
    expect(t).toContain('Fideos Baguel')
    expect(t).not.toContain('El Apache Bebidas')
  })
  it('con precio a mano muestra subtotal y descuento', () => {
    const t = ticket({ venta: { ...base.venta, total: 23000, ajuste: -2000 } })
    expect(t).toMatch(/Subtotal\|+\$ ?25\.000/)
    expect(t).toMatch(/Descuento\|+− \$ ?2\.000/)
    expect(t).toMatch(/TOTAL\|+\$ ?23\.000/)
  })
  it('en cuenta corriente muestra el vencimiento y el saldo del cliente', () => {
    const t = ticket({
      venta: { ...base.venta, cliente: 'KIOSCO LA ESQUINA', forma_pago: 'cuenta_corriente', vence_el: '2027-01-12' },
      cliente: { saldo: 180000, direccion: 'Belgrano 10', telefono: '351 444-0000' },
    })
    expect(t).toContain('KIOSCO LA ESQUINA')
    expect(t).toContain('Belgrano 10')
    expect(t).toContain('Vence el')
    expect(t).toMatch(/Saldo de cuenta corriente al emitir\|+\$ ?180\.000/)
  })
  it('en un pago combinado figura cada medio con su importe, y el saldo solo si una parte quedó en la cuenta', () => {
    const combinada = { ...base.venta, forma_pago: 'combinado', pago_efectivo: 10000, pago_transferencia: 15000, pago_cuenta_corriente: 0 }
    const t = ticket({ venta: combinada, cliente: { saldo: 180000, direccion: '', telefono: '' } })
    expect(t).toMatch(/Pago: \|*Efectivo \$ ?10\.000 \+ Transferencia \$ ?15\.000/)
    expect(t).not.toContain('Saldo de cuenta corriente')
    const conCuenta = ticket({ venta: { ...combinada, pago_transferencia: 0, pago_cuenta_corriente: 15000, vence_el: '2027-01-12' }, cliente: { saldo: 195000, direccion: '', telefono: '' } })
    expect(conCuenta).toMatch(/Pago: \|*Efectivo \$ ?10\.000 \+ Cuenta corriente \$ ?15\.000/)
    expect(conCuenta).toMatch(/Saldo de cuenta corriente al emitir\|+\$ ?195\.000/)
  })
  it('el pago a definir y la anulación quedan a la vista', () => {
    expect(ticket({ venta: { ...base.venta, forma_pago: 'a_definir' } })).toContain('A definir en la entrega')
    expect(ticket({ venta: { ...base.venta, estado: 'anulada' } })).toContain('Anulado')
    expect(ticket()).not.toContain('Anulado')
  })
})
