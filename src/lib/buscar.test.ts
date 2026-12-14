import { describe, expect, it } from 'vitest'
import { coincide, normalizar } from './buscar'

describe('búsqueda por tipeo', () => {
  it('ignora mayúsculas y tildes', () => {
    expect(normalizar('  Agua Mineral Ñandú ')).toBe('agua mineral nandu')
    expect(coincide('FERNET BRANCA 750', 'fernet')).toBe(true)
    expect(coincide('GASEOSA LIMÓN', 'limon')).toBe(true)
  })

  it('cada palabra puede estar en cualquier parte', () => {
    expect(coincide('SPEED 12X473ML', 'speed 473')).toBe(true)
    expect(coincide('COCA COLA ZERO 2,25 L', 'zero coca')).toBe(true)
    expect(coincide('COCA COLA ZERO 2,25 L', 'coca light')).toBe(false)
  })

  it('sin texto coincide todo', () => {
    expect(coincide('LO QUE SEA', '   ')).toBe(true)
  })
})
