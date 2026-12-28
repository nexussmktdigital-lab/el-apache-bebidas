import { describe, expect, it } from 'vitest'
import { calcularVuelto, COMBINADO_VACIO, destinoDelPago, formaEnComprobante, leerCombinado, pagoEnComprobante, pagosDeVenta, ponerElResto, textoADefinir, textosDePagos, totalesPorMedio } from './pago'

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

describe('pago combinado', () => {
  const combinada = { forma_pago: 'combinado' as const, total: 56988, pago_efectivo: 30000, pago_transferencia: 26988, pago_cuenta_corriente: 0, estado: 'confirmada' }

  it('en el comprobante figura cada medio con su importe', () => {
    expect(pagoEnComprobante(combinada)).toBe('Efectivo $ 30.000 + Transferencia $ 26.988')
    expect(pagoEnComprobante({ forma_pago: 'combinado', total: 50000, pago_efectivo: 10000, pago_transferencia: 15000, pago_cuenta_corriente: 25000 })).toBe(
      'Efectivo $ 10.000 + Transferencia $ 15.000 + Cuenta corriente $ 25.000',
    )
    // Las ventas de un solo medio siguen figurando como antes.
    expect(pagoEnComprobante({ forma_pago: 'efectivo', total: 1000, pago_efectivo: 1000 })).toBe('Efectivo')
    expect(pagoEnComprobante({ forma_pago: 'a_definir', total: 1000 })).toBe('A definir en la entrega')
  })

  it('una venta de un solo medio lleva el total en ese medio, aunque no traiga los importes', () => {
    expect(pagosDeVenta({ forma_pago: 'transferencia', total: 8000 })).toEqual({ efectivo: 0, transferencia: 8000, cuenta_corriente: 0 })
    expect(pagosDeVenta({ forma_pago: 'a_definir', total: 8000 })).toEqual({ efectivo: 0, transferencia: 0, cuenta_corriente: 0 })
    expect(pagosDeVenta(combinada)).toEqual({ efectivo: 30000, transferencia: 26988, cuenta_corriente: 0 })
  })

  it('se puede confirmar solo si los importes suman el total con dos medios o más', () => {
    expect(leerCombinado(COMBINADO_VACIO, 50000).error).toBe('Escribí cuánto paga con cada medio.')
    expect(leerCombinado({ ...COMBINADO_VACIO, efectivo: '20000' }, 50000)).toMatchObject({ resta: 30000, error: 'Faltan $ 30.000 para llegar al total.' })
    expect(leerCombinado({ efectivo: '20000', transferencia: '40000', cuenta_corriente: '' }, 50000)).toMatchObject({ resta: -10000, error: 'Los importes se pasan del total por $ 10.000.' })
    expect(leerCombinado({ ...COMBINADO_VACIO, efectivo: '50000' }, 50000).error).toContain('al menos dos medios')
    expect(leerCombinado({ efectivo: '20000', transferencia: '', cuenta_corriente: '30000' }, 50000)).toEqual({
      pagos: { efectivo: 20000, transferencia: 0, cuenta_corriente: 30000 },
      suma: 50000,
      resta: 0,
      error: null,
    })
  })

  it('"poner el resto" completa lo que falta en el medio elegido', () => {
    const conEfectivo = { ...COMBINADO_VACIO, efectivo: '20000' }
    expect(ponerElResto(conEfectivo, 'transferencia', 50000)).toEqual({ efectivo: '20000', transferencia: '30000', cuenta_corriente: '' })
    // Si ese medio ya tenía algo, se le suma.
    expect(ponerElResto(conEfectivo, 'efectivo', 50000).efectivo).toBe('50000')
    // Si no falta nada, no cambia.
    const justo = { efectivo: '20000', transferencia: '30000', cuenta_corriente: '' }
    expect(ponerElResto(justo, 'cuenta_corriente', 50000)).toBe(justo)
  })

  it('para corregir, arranca con los importes que tenía la venta', () => {
    expect(textosDePagos(pagosDeVenta(combinada))).toEqual({ efectivo: '30000', transferencia: '26988', cuenta_corriente: '' })
  })

  it('los totales por medio reparten lo combinado y dejan aparte lo que está a definir', () => {
    const ventas = [
      combinada,
      { forma_pago: 'efectivo' as const, total: 10000, pago_efectivo: 10000, pago_transferencia: 0, pago_cuenta_corriente: 0, estado: 'confirmada' },
      { forma_pago: 'cuenta_corriente' as const, total: 5000, pago_efectivo: 0, pago_transferencia: 0, pago_cuenta_corriente: 5000, estado: 'confirmada' },
      { forma_pago: 'a_definir' as const, total: 7000, pago_efectivo: 0, pago_transferencia: 0, pago_cuenta_corriente: 0, estado: 'confirmada' },
      { forma_pago: 'efectivo' as const, total: 99000, pago_efectivo: 99000, pago_transferencia: 0, pago_cuenta_corriente: 0, estado: 'anulada' },
    ]
    expect(totalesPorMedio(ventas)).toEqual({ efectivo: 40000, transferencia: 26988, cuenta_corriente: 5000, a_definir: 7000 })
  })
})
