import { describe, expect, it } from 'vitest'
import { calcularVuelto, destinoDelPago, formaEnComprobante, textoADefinir } from './pago'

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

describe('vuelto de un cobro en efectivo', () => {
  it('paga con más: dice cuánto hay que devolver', () => {
    expect(calcularVuelto(56988, 60000)).toEqual({ tipo: 'vuelto', importe: 3012 })
    expect(calcularVuelto(7020, 10000)).toEqual({ tipo: 'vuelto', importe: 2980 })
  })
  it('paga justo: no hay vuelto', () => {
    expect(calcularVuelto(24350, 24350)).toEqual({ tipo: 'justo', importe: 0 })
  })
  it('paga con menos: dice cuánto falta', () => {
    expect(calcularVuelto(24350, 20000)).toEqual({ tipo: 'falta', importe: 4350 })
  })
  it('sin importe escrito o sin nada que cobrar no dice nada', () => {
    expect(calcularVuelto(24350, null)).toBeNull()
    expect(calcularVuelto(24350, 0)).toBeNull()
    expect(calcularVuelto(0, 1000)).toBeNull()
  })
})
