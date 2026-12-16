import { describe, expect, it } from 'vitest'
import { enSucursal, valorStock } from './stock'

const p = {
  activo: true, costo_actual: 100, stock_actual: 12, stock_minimo: 5, stock_bajo: true, vence_proximo: '2027-01-01',
  stocks: { ac: { actual: 10, minimo: 0, vence: '2027-01-01' }, li: { actual: 2, minimo: 5, vence: null } },
}

describe('stock por sucursal', () => {
  it('muestra el stock, el mínimo y los avisos de la sucursal elegida', () => {
    expect(enSucursal(p, 'ac')).toMatchObject({ stock_actual: 10, stock_minimo: 0, stock_bajo: false, vence_proximo: '2027-01-01' })
    expect(enSucursal(p, 'li')).toMatchObject({ stock_actual: 2, stock_minimo: 5, stock_bajo: true, vence_proximo: null })
  })
  it('con todas deja el total, y una sucursal sin datos es cero', () => {
    expect(enSucursal(p, null)).toBe(p)
    expect(enSucursal(p, 'otra')).toMatchObject({ stock_actual: 0, stock_minimo: 0, stock_bajo: false })
  })
  it('valúa el stock de los activos a costo', () => {
    const lista = [p, { ...p, activo: false }, { ...p, costo_actual: null }]
    expect(valorStock(lista)).toEqual({ productos: 2, valor_costo: 1200 })
    expect(valorStock(lista.map((x) => enSucursal(x, 'li'))).valor_costo).toBe(200)
  })
})
