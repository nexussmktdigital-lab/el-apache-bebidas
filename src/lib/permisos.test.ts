import { describe, it, expect } from 'vitest'
import { puede, puedeVer } from './permisos'

describe('permisos por rol', () => {
  it('Ventas y cobros (vendedoras de Liceo) vende y cobra, pero no ve costos ni informes', () => {
    expect(puede('reparto', 'vender')).toBe(true)
    expect(puede('reparto', 'registrar_pagos')).toBe(true)
    expect(puede('reparto', 'ver_costos')).toBe(false)
    expect(puede('reparto', 'anular_ventas')).toBe(false)
    expect(puede('reparto', 'corregir_pago')).toBe(false)
    expect(puedeVer('reparto', 'informes')).toBe(false)
    expect(puedeVer('reparto', 'compras')).toBe(false)
    expect(puedeVer('reparto', 'gastos')).toBe(false)
    expect(puedeVer('reparto', 'caja')).toBe(true)
    expect(puede('reparto', 'manejar_caja')).toBe(false)
  })

  it('Ventas, caja y gastos (Patricia) suma abrir y cerrar la caja y cargar gastos, nada más', () => {
    for (const a of ['vender', 'registrar_pagos', 'manejar_caja', 'cargar_gastos', 'corregir_pago'] as const) expect(puede('ventas_caja', a)).toBe(true)
    for (const a of ['ver_costos', 'anular_ventas', 'editar_clientes', 'editar_precios', 'administrar_caja', 'administrar_gastos'] as const) expect(puede('ventas_caja', a)).toBe(false)
    expect(puedeVer('ventas_caja', 'gastos')).toBe(true)
    expect(puedeVer('ventas_caja', 'informes')).toBe(false)
  })

  it('Administración (Thiago) ve costos pero no ganancias, informes ni usuarios', () => {
    expect(puede('administracion', 'ver_costos')).toBe(true)
    expect(puede('administracion', 'ver_ganancias')).toBe(false)
    expect(puede('administracion', 'anular_ventas')).toBe(true)
    expect(puede('administracion', 'corregir_pago')).toBe(true)
    expect(puede('administracion', 'manejar_caja')).toBe(true)
    expect(puede('administracion', 'anular_ventas_antiguas')).toBe(false)
    expect(puedeVer('administracion', 'informes')).toBe(false)
    expect(puedeVer('administracion', 'compras')).toBe(false)
    expect(puedeVer('administracion', 'traslados')).toBe(false)
    expect(puede('administracion', 'cargar_compras')).toBe(false)
    expect(puedeVer('administracion', 'usuarios')).toBe(false)
  })

  it('Lorenzo (superusuario) puede todo', () => {
    expect(puedeVer('superusuario', 'usuarios')).toBe(true)
    expect(puede('superusuario', 'ver_ganancias')).toBe(true)
    expect(puede('superusuario', 'importar_datos')).toBe(true)
    expect(puedeVer('superusuario', 'compras')).toBe(true)
    expect(puede('superusuario', 'trasladar_stock')).toBe(true)
  })

  it('solo Lorenzo cambia el precio o el total al vender', () => {
    expect(puede('superusuario', 'cambiar_precio_venta')).toBe(true)
    for (const rol of ['administracion', 'ventas_caja', 'reparto'] as const) expect(puede(rol, 'cambiar_precio_venta')).toBe(false)
  })

  it('sin rol no se puede nada', () => {
    expect(puedeVer(null, 'inicio')).toBe(false)
    expect(puede(undefined, 'vender')).toBe(false)
  })
})
