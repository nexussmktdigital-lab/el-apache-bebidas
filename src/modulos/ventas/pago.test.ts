import { describe, expect, it } from 'vitest'
import { destinoDelPago, formaEnComprobante, textoADefinir } from './pago'

describe('pago a definir', () => {
  it('en el comprobante dice que el pago se define en la entrega', () => {
    expect(formaEnComprobante('a_definir')).toBe('A definir en la entrega')
    expect(formaEnComprobante('efectivo')).toBe('Efectivo')
    expect(formaEnComprobante('cuenta_corriente')).toBe('Cuenta corriente')
  })

  it('cuenta las ventas pendientes en singular y en plural', () => {
    expect(textoADefinir(1)).toBe('1 venta con el pago a definir')
    expect(textoADefinir(4)).toBe('4 ventas con el pago a definir')
  })

  it('avisa a dónde va la plata, también con la caja cerrada', () => {
    expect(destinoDelPago('efectivo', false)).toContain('caja abierta')
    expect(destinoDelPago('efectivo', true)).toContain('próxima apertura')
    expect(destinoDelPago('transferencia', true)).toContain('no pasa por el cajón')
    expect(destinoDelPago('cuenta_corriente', false)).toContain('cuenta corriente')
  })
})
