import { describe, it, expect } from 'vitest'
import { cuentasConAviso } from './avisos'

const c = (nombre: string, saldo: number, estado: 'al_dia' | 'por_vencer' | 'vencida', vence_el: string | null) => ({ nombre, saldo, estado, vence_el })

describe('avisos de cuentas corrientes', () => {
  it('muestra solo las que deben y están vencidas o por vencer, con las vencidas primero', () => {
    const lista = cuentasConAviso([
      c('Al día', 5000, 'al_dia', '2026-12-30'),
      c('Vence mañana', 3000, 'por_vencer', '2026-12-15'),
      c('Vencida hace poco', 1000, 'vencida', '2026-12-12'),
      c('Sin deuda', 0, 'vencida', '2026-12-01'),
      c('Vence hoy', 2000, 'por_vencer', '2026-12-14'),
      c('Vencida hace mucho', 8000, 'vencida', '2026-11-20'),
    ])
    expect(lista.map((x) => x.nombre)).toEqual(['Vencida hace mucho', 'Vencida hace poco', 'Vence hoy', 'Vence mañana'])
  })
})
