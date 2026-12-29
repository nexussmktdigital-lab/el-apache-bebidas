import { describe, it, expect } from 'vitest'
import { diasEntre, leerPorcentaje, periodoAnterior, periodoDesde, porMes, textoPorcentaje, totalComisiones, totalizar, variacion } from './api'

const fila = (dia: string, ventas: number, costo: number, gastos: number) => ({
  dia,
  ventas_cantidad: ventas ? 1 : 0,
  ventas,
  costo,
  ganancia_bruta: ventas - costo,
  gastos_cantidad: gastos ? 1 : 0,
  gastos,
  resultado: ventas - costo - gastos,
})

describe('informes', () => {
  it('totaliza el balance', () => {
    const t = totalizar([fila('2026-11-01', 1000, 600, 100), fila('2026-11-02', 500, 300, 0)])
    expect(t).toEqual({ ventas_cantidad: 2, ventas: 1500, costo: 900, ganancia_bruta: 600, gastos_cantidad: 1, gastos: 100, resultado: 500 })
  })
  it('agrupa por mes', () => {
    const m = porMes([fila('2026-10-30', 100, 50, 0), fila('2026-11-01', 1000, 600, 100), fila('2026-11-15', 500, 300, 0)])
    expect(m.map((f) => [f.dia, f.ventas, f.resultado])).toEqual([
      ['2026-10', 100, 50],
      ['2026-11', 1500, 500],
    ])
  })
})


describe('comparación de períodos', () => {
  it('cuenta los días incluyendo los dos extremos', () => {
    expect(diasEntre('2026-12-14', '2026-12-14')).toBe(1)
    expect(diasEntre('2026-12-08', '2026-12-14')).toBe(7)
    expect(diasEntre('2026-02-20', '2026-03-05')).toBe(14)
  })
  it('un rango cualquiera se compara con los mismos días justo antes', () => {
    expect(periodoAnterior('2026-12-14', '2026-12-14')).toEqual({ desde: '2026-12-13', hasta: '2026-12-13' })
    expect(periodoAnterior('2026-12-08', '2026-12-14')).toEqual({ desde: '2026-12-01', hasta: '2026-12-07' })
    expect(periodoAnterior('2026-11-15', '2026-12-14')).toEqual({ desde: '2026-10-16', hasta: '2026-11-14' })
  })
  it('"este mes" se compara con los mismos días del mes anterior', () => {
    expect(periodoAnterior('2026-12-01', '2026-12-14')).toEqual({ desde: '2026-11-01', hasta: '2026-11-14' })
    expect(periodoAnterior('2027-01-01', '2027-01-10')).toEqual({ desde: '2026-12-01', hasta: '2026-12-10' })
    expect(periodoAnterior('2027-03-01', '2027-03-30')).toEqual({ desde: '2027-02-01', hasta: '2027-02-28' })
  })
  it('un mes completo se compara con el mes anterior completo', () => {
    expect(periodoAnterior('2026-11-01', '2026-11-30')).toEqual({ desde: '2026-10-01', hasta: '2026-10-31' })
    expect(periodoAnterior('2027-03-01', '2027-03-31')).toEqual({ desde: '2027-02-01', hasta: '2027-02-28' })
  })
  it('"este año" se compara con los mismos días del año anterior', () => {
    expect(periodoAnterior('2027-01-01', '2027-05-20')).toEqual({ desde: '2026-01-01', hasta: '2026-05-20' })
  })
  it('otra fecha arma un período de la misma duración', () => {
    expect(periodoDesde('2026-06-01', '2026-12-08', '2026-12-14')).toEqual({ desde: '2026-06-01', hasta: '2026-06-07' })
  })
  it('calcula la variación y no divide por cero', () => {
    expect(variacion(1200, 1000)).toBe(20)
    expect(variacion(500, -1000)).toBe(150)
    expect(variacion(100, 0)).toBeNull()
  })
})

describe('comisiones', () => {
  it('lee el porcentaje como se escriba', () => {
    expect(leerPorcentaje('3')).toEqual({ valor: 3, error: null })
    expect(leerPorcentaje('2,5')).toEqual({ valor: 2.5, error: null })
    expect(leerPorcentaje(' 2.75 % ')).toEqual({ valor: 2.75, error: null })
    expect(leerPorcentaje('100')).toEqual({ valor: 100, error: null })
    expect(leerPorcentaje('2,')).toEqual({ valor: 2, error: null })
  })
  it('vacío o cero es sin comisión', () => {
    expect(leerPorcentaje('')).toEqual({ valor: null, error: null })
    expect(leerPorcentaje('  ')).toEqual({ valor: null, error: null })
    expect(leerPorcentaje('0')).toEqual({ valor: null, error: null })
    expect(leerPorcentaje('0,00')).toEqual({ valor: null, error: null })
  })
  it('rechaza lo que no es un porcentaje de 0 a 100 con hasta dos decimales', () => {
    for (const mal of ['100,01', '101', '-3', 'tres', '2,555', '1.000', '3 5', '2,5,1']) {
      const r = leerPorcentaje(mal)
      expect(r.valor, mal).toBeNull()
      expect(r.error, mal).toMatch(/entre 0 y 100/)
    }
  })
  it('muestra el porcentaje con coma y sin ceros de más', () => {
    expect(textoPorcentaje(3)).toBe('3')
    expect(textoPorcentaje(2.5)).toBe('2,5')
    expect(textoPorcentaje(1.25)).toBe('1,25')
    expect(textoPorcentaje(null)).toBe('')
    // Lo que se muestra se vuelve a leer igual.
    for (const n of [0.5, 1.25, 3, 12.5, 100]) expect(leerPorcentaje(textoPorcentaje(n)).valor).toBe(n)
  })
  it('suma las comisiones', () => {
    expect(totalComisiones([{ comision: 300000 }, { comision: 0 }, { comision: 12500 }])).toBe(312500)
    expect(totalComisiones([])).toBe(0)
  })
})
