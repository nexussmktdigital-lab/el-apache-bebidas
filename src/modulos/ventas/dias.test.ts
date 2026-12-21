import { describe, expect, it } from 'vitest'
import { diaCorto, diaLargo, resumenPorDia } from './dias'

describe('resumenPorDia', () => {
  it('junta las ventas de cada día, del más nuevo al más viejo', () => {
    const r = resumenPorDia([
      { dia: '2026-12-18', estado: 'confirmada', total: 1000 },
      { dia: '2026-12-19', estado: 'confirmada', total: 5000 },
      { dia: '2026-12-18', estado: 'confirmada', total: 2500 },
    ])
    expect(r).toEqual([
      { dia: '2026-12-19', cantidad: 1, total: 5000 },
      { dia: '2026-12-18', cantidad: 2, total: 3500 },
    ])
  })

  it('no cuenta ni suma las anuladas, pero el día sigue figurando', () => {
    const r = resumenPorDia([
      { dia: '2026-12-19', estado: 'anulada', total: 9000 },
      { dia: '2026-12-19', estado: 'confirmada', total: 4000 },
      { dia: '2026-12-17', estado: 'anulada', total: 700 },
    ])
    expect(r).toEqual([
      { dia: '2026-12-19', cantidad: 1, total: 4000 },
      { dia: '2026-12-17', cantidad: 0, total: 0 },
    ])
  })

  it('sin ventas no devuelve días', () => {
    expect(resumenPorDia([])).toEqual([])
  })
})

describe('nombres de los días', () => {
  it('escribe el día de la semana sin depender de la zona horaria', () => {
    expect(diaCorto('2026-12-19')).toBe('sáb 19/12')
    expect(diaCorto('2026-12-21')).toBe('lun 21/12')
    expect(diaCorto('2027-01-03')).toBe('dom 3/1')
    expect(diaLargo('2026-12-19')).toBe('sábado 19/12/2026')
  })

  it('devuelve el texto tal cual si no es una fecha', () => {
    expect(diaCorto('')).toBe('')
    expect(diaLargo('nada')).toBe('nada')
  })
})
