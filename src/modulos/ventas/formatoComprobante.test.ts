import { describe, it, expect } from 'vitest'
import { guardarFormato, leerFormato } from './formatoComprobante'

function almacen(inicial: Record<string, string> = {}) {
  const datos = { ...inicial }
  return { datos, getItem: (k: string) => datos[k] ?? null, setItem: (k: string, v: string) => void (datos[k] = v) }
}

describe('papel del comprobante', () => {
  it('sin nada guardado es la hoja A4', () => {
    expect(leerFormato(almacen())).toBe('hoja')
    expect(leerFormato(null)).toBe('hoja')
  })
  it('recuerda el ticket en el equipo y deja volver a la hoja', () => {
    const a = almacen()
    guardarFormato('ticket', a)
    expect(leerFormato(a)).toBe('ticket')
    guardarFormato('hoja', a)
    expect(leerFormato(a)).toBe('hoja')
  })
  it('un valor desconocido se toma como hoja A4', () => {
    expect(leerFormato(almacen({ 'apache-formato-comprobante': 'rollo' }))).toBe('hoja')
  })
  it('si el navegador no deja leer ni guardar, sigue con la hoja A4', () => {
    const roto = {
      getItem: () => { throw new Error('bloqueado') },
      setItem: () => { throw new Error('bloqueado') },
    }
    expect(() => guardarFormato('ticket', roto)).not.toThrow()
    expect(leerFormato(roto)).toBe('hoja')
  })
})
