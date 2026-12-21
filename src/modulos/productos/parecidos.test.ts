import { describe, expect, it } from 'vitest'
import { claveNombre, productosParecidos } from './parecidos'

const p = (nombre: string, activo = true) => ({ id: nombre + (activo ? '' : '-off'), nombre, activo })
const lista = [
  p('COCA COLA 1,5L'),
  p('COCA COLA 2,25 L'),
  p('COCA COLA ZERO 1,5L'),
  p('COCA-COLA 500ML', false),
  p('MONSTER MANGO'),
  p('MONSTER DURAZNO 6X473ML'),
  p('FERNET BRANCA 750'),
  p('AGUA NATIVA 2L'),
]
const nombres = (texto: string, max?: number) => productosParecidos(texto, lista, max).lista.map((x) => x.nombre)

describe('productos parecidos al escribir el nombre', () => {
  it('compara sin mayúsculas, tildes, espacios ni signos', () => {
    expect(claveNombre(' Coca-Cola 1,5 L ')).toBe('cocacola15l')
    expect(claveNombre('Limón 2.25L')).toBe('limon225l')
  })

  it('con una sola letra todavía no muestra nada', () => {
    expect(productosParecidos('c', lista)).toEqual({ lista: [], resto: 0, igual: null })
    expect(productosParecidos('  ', lista).lista).toEqual([])
  })

  it('va mostrando los ya cargados a medida que se escribe', () => {
    expect(nombres('coc')).toEqual(['COCA COLA 1,5L', 'COCA COLA 2,25 L', 'COCA COLA ZERO 1,5L', 'COCA-COLA 500ML'])
    expect(nombres('coca cola 1')).toEqual(['COCA COLA 1,5L', 'COCA COLA ZERO 1,5L'])
    expect(nombres('fernet')).toEqual(['FERNET BRANCA 750'])
    expect(nombres('vino tinto')).toEqual([])
  })

  it('encuentra el mismo producto aunque el nombre esté escrito distinto', () => {
    for (const texto of ['coca cola 1.5L', 'Coca-Cola 1,5 L', 'COCA COLA 1,5L', 'cocacola 1.5 l']) {
      const r = productosParecidos(texto, lista)
      expect(r.igual?.nombre, texto).toBe('COCA COLA 1,5L')
      expect(r.lista[0].nombre, texto).toBe('COCA COLA 1,5L')
    }
  })

  it('si no es el mismo nombre, no lo da por repetido', () => {
    expect(productosParecidos('coca cola 1', lista).igual).toBeNull()
    expect(productosParecidos('coca cola 3L', lista).igual).toBeNull()
  })

  it('muestra el cargado con nombre más corto: es el mismo con el formato agregado', () => {
    const r = productosParecidos('monster mango 6x473ml', lista)
    expect(r.lista.map((x) => x.nombre)).toEqual(['MONSTER MANGO'])
    expect(r.igual).toBeNull()
  })

  it('las palabras pueden ir en otro orden', () => {
    expect(nombres('zero coca')).toEqual(['COCA COLA ZERO 1,5L'])
  })

  it('también avisa de los desactivados, después de los activos', () => {
    expect(nombres('coca cola 500')).toEqual(['COCA-COLA 500ML'])
    expect(productosParecidos('coca-cola 500 ml', lista).igual?.activo).toBe(false)
    expect(nombres('coca').at(-1)).toBe('COCA-COLA 500ML')
  })

  it('muestra hasta el máximo y dice cuántos quedan', () => {
    const r = productosParecidos('coca', lista, 2)
    expect(r.lista).toHaveLength(2)
    expect(r.resto).toBe(2)
  })
})
