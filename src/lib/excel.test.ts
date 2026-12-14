import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { armarLibro, serieExcel, type HojaExcel } from './excel'

type Fila = { nombre: string; dia: string; total: number; margen: number | null }

const hoja: HojaExcel<Fila> = {
  nombre: 'Ventas',
  titulo: ['El Apache Bebidas · Ventas', 'Del 01/12/2026 al 14/12/2026'],
  columnas: [
    { titulo: 'Cliente', valor: (f) => f.nombre },
    { titulo: 'Fecha', valor: (f) => f.dia, tipo: 'fecha' },
    { titulo: 'Total', valor: (f) => f.total, tipo: 'pesos' },
    { titulo: 'Margen', valor: (f) => f.margen, tipo: 'porcentaje' },
  ],
  filas: [
    { nombre: 'Kiosco El Trébol', dia: '2026-12-14', total: 175300, margen: 22.5 },
    { nombre: 'Sin margen', dia: '2026-12-01', total: -500, margen: null },
  ],
}

describe('exportación a Excel', () => {
  it('convierte fechas sin correrse por la zona horaria', () => {
    expect(serieExcel('1900-03-01')).toBe(61)
    expect(serieExcel('2026-12-14')).toBe(46370)
    expect(serieExcel('cualquier cosa')).toBeNull()
  })

  it('guarda títulos, encabezados y números con formato, y se puede volver a leer', () => {
    const buffer = XLSX.write(armarLibro(XLSX, [hoja]), { type: 'buffer', bookType: 'xlsx' })
    const ws = XLSX.read(buffer, { type: 'buffer', cellNF: true }).Sheets['Ventas']
    expect(ws.A1.v).toBe('El Apache Bebidas · Ventas')
    expect(ws.A4.v).toBe('Cliente')
    expect(ws.C5).toMatchObject({ t: 'n', v: 175300, z: '"$" #,##0;-"$" #,##0' })
    expect(ws.B5).toMatchObject({ t: 'n', v: 46370, z: 'dd/mm/yyyy' })
    expect(ws.D5.v).toBe(22.5)
    expect(ws.D6).toBeUndefined()
    expect(ws.C6.v).toBe(-500)
    expect(ws['!autofilter']?.ref).toBe('A4:D6')
  })

  it('respeta el formato de cada fila cuando una columna mezcla importes y porcentajes', () => {
    type R = { v: number; t: 'pesos' | 'porcentaje' }
    const h: HojaExcel<R> = { nombre: 'Mixta', columnas: [{ titulo: 'Valor', valor: (r) => r.v, tipoFila: (r) => r.t }], filas: [{ v: 1000, t: 'pesos' }, { v: 22.5, t: 'porcentaje' }] }
    const ws = XLSX.read(XLSX.write(armarLibro(XLSX, [h]), { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer', cellNF: true }).Sheets['Mixta']
    expect(ws.A2.z).toBe('"$" #,##0;-"$" #,##0')
    expect(ws.A3.z).toBe('0.0" %"')
  })
})
