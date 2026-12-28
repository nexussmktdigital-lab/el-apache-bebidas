import { describe, it, expect } from 'vitest'
import { guardarFormato, leerFormato, paginaTicket } from './formatoComprobante'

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

describe('página del ticket', () => {
  it('mide lo que mide el ticket, no el rollo entero', () => {
    // 348 px de alto en pantalla son 92,1 mm: se redondea para arriba y se suman 2 mm de aire.
    expect(paginaTicket(348)).toBe('@page { size: 80mm 95mm; margin: 0; }')
    expect(paginaTicket(1200)).toBe('@page { size: 80mm 320mm; margin: 0; }')
  })
  it('un ticket muy corto igual sale con un largo que la impresora pueda cortar', () => {
    expect(paginaTicket(60)).toBe('@page { size: 80mm 40mm; margin: 0; }')
  })
  it('si no se pudo medir, el largo lo decide la impresora', () => {
    expect(paginaTicket(0)).toBe('@page { size: auto; margin: 0; }')
    expect(paginaTicket(Number.NaN)).toBe('@page { size: auto; margin: 0; }')
  })
})
