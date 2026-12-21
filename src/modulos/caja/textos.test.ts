import { describe, it, expect } from 'vitest'
import { describirMovimiento, efectivoPropuesto, textoDiferencia } from './textos'

const base = { importe: 1000, motivo: '', venta_numero: null, cliente: null, gasto_categoria: null, gasto_pagado_a: null, gasto_detalle: null }

describe('textos de la caja', () => {
  it('describe cada movimiento', () => {
    expect(describirMovimiento({ ...base, origen: 'venta', venta_numero: 102 })).toBe('Venta N.º 000102')
    expect(describirMovimiento({ ...base, origen: 'anulacion', venta_numero: 7, cliente: 'KIOSCO' })).toBe('Anulación, venta N.º 000007 · KIOSCO')
    expect(describirMovimiento({ ...base, origen: 'salida', motivo: 'RETIRO' })).toBe('Sale plata · RETIRO')
  })
  it('un gasto sin detalle (Ventas y cobros no lo recibe) queda solo como gasto', () => {
    expect(describirMovimiento({ ...base, origen: 'gasto' })).toBe('Gasto')
    expect(describirMovimiento({ ...base, origen: 'gasto', gasto_categoria: 'COMBUSTIBLE', gasto_pagado_a: 'YPF', gasto_detalle: '' })).toBe('Gasto · COMBUSTIBLE · YPF')
  })
  it('diferencia y efectivo propuesto', () => {
    expect(textoDiferencia(0)).toBe('Sin diferencia')
    expect(textoDiferencia(500)).toBe('Sobran $ 500')
    expect(textoDiferencia(-1000)).toBe('Faltan $ 1.000')
    expect(efectivoPropuesto(null)).toBeNull()
    expect(efectivoPropuesto({ cerrada_en: '', efectivo_contado: 10000, efectivo_retirado: 0, sin_caja: 27000 })).toBe(37000)
    expect(efectivoPropuesto({ cerrada_en: '', efectivo_contado: 1000, efectivo_retirado: 0, sin_caja: -3000 })).toBe(0)
  })
  it('al abrir propone lo que quedó: lo contado menos lo que se retiró al cerrar', () => {
    expect(efectivoPropuesto({ cerrada_en: '', efectivo_contado: 11217573, efectivo_retirado: 11197573, sin_caja: 0 })).toBe(20000)
    expect(efectivoPropuesto({ cerrada_en: '', efectivo_contado: 50000, efectivo_retirado: 50000, sin_caja: 0 })).toBe(0)
    // Lo que entró con la caja cerrada (por ejemplo, un reparto que pagó tarde) se suma a lo que quedó.
    expect(efectivoPropuesto({ cerrada_en: '', efectivo_contado: 50000, efectivo_retirado: 40000, sin_caja: 15000 })).toBe(25000)
  })
})
