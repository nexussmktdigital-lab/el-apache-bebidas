import { describe, it, expect } from 'vitest'
import { esSoloFideosBaguel, nombreComprobante } from './marcaComprobante'

const item = (marca: string | null, categoria: string | null) => ({ producto: { marca: marca ? { nombre: marca } : null, categoria: categoria ? { nombre: categoria } : null } })
const fideo = item('BAGUEL', 'FIDEOS')
const negocio = { nombre_negocio: 'El Apache Bebidas' }

describe('marca del comprobante', () => {
  it('solo fideos Baguel: sale como Fideos Baguel', () => {
    expect(esSoloFideosBaguel([fideo, fideo])).toBe(true)
    expect(nombreComprobante([fideo], negocio)).toBe('Fideos Baguel')
  })
  it('con cualquier otro producto sigue siendo del negocio', () => {
    expect(esSoloFideosBaguel([fideo, item('COCA COLA', 'GASEOSAS')])).toBe(false)
    expect(esSoloFideosBaguel([fideo, item('BAGUEL', 'HARINA')])).toBe(false)
    expect(esSoloFideosBaguel([item('BAGUEL', 'JUGOS')])).toBe(false)
    expect(esSoloFideosBaguel([fideo, item(null, 'FIDEOS')])).toBe(false)
    expect(nombreComprobante([item('BAGUEL', 'HARINA')], negocio)).toBe('El Apache Bebidas')
  })
  it('sin renglones o sin datos del producto no cambia la marca', () => {
    expect(esSoloFideosBaguel([])).toBe(false)
    expect(esSoloFideosBaguel([{}])).toBe(false)
    expect(esSoloFideosBaguel([{ producto: null }])).toBe(false)
  })
})
