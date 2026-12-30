import type { RolUsuario } from '@/tipos/supabase'

// Qué puede ver y hacer cada rol en la interfaz.
// La base de datos aplica lo mismo con RLS: esto solo decide qué mostrar.

export type Pantalla =
  | 'inicio'
  | 'ventas'
  | 'clientes'
  | 'caja'
  | 'productos'
  | 'compras'
  | 'traslados'
  | 'gastos'
  | 'informes'
  | 'usuarios'
  | 'configuracion'
  | 'importacion'

export type Accion =
  | 'ver_costos'
  | 'ver_ganancias'
  | 'editar_productos'
  | 'editar_precios'
  | 'ajustar_stock'
  | 'cargar_compras'
  | 'trasladar_stock'
  | 'vender'
  | 'cambiar_precio_venta'
  | 'anular_ventas'
  | 'corregir_pago'
  | 'anular_ventas_antiguas'
  | 'editar_clientes'
  | 'registrar_pagos'
  | 'cargar_gastos'
  | 'administrar_gastos'
  | 'manejar_caja'
  | 'administrar_caja'
  | 'ver_informes'
  | 'administrar_usuarios'
  | 'importar_datos'

const PANTALLAS: Record<RolUsuario, Pantalla[]> = {
  superusuario: ['inicio', 'ventas', 'clientes', 'productos', 'compras', 'traslados', 'caja', 'gastos', 'informes', 'usuarios', 'configuracion', 'importacion'],
  administracion: ['inicio', 'ventas', 'clientes', 'productos', 'caja', 'gastos'],
  ventas_caja: ['inicio', 'ventas', 'clientes', 'productos', 'caja', 'gastos'],
  reparto: ['inicio', 'ventas', 'clientes', 'productos', 'caja'],
}

const ACCIONES: Record<RolUsuario, Accion[]> = {
  superusuario: [
    'ver_costos',
    'ver_ganancias',
    'editar_productos',
    'editar_precios',
    'ajustar_stock',
    'cargar_compras',
    'trasladar_stock',
    'vender',
    'cambiar_precio_venta', // precio o total a mano al vender: solo el superusuario
    'anular_ventas',
    'anular_ventas_antiguas',
    'corregir_pago', // forma de pago de una venta ya cobrada
    'editar_clientes',
    'registrar_pagos',
    'cargar_gastos',
    'administrar_gastos', // anular y editar categorías
    'manejar_caja', // abrir y cerrar
    'administrar_caja', // entradas, salidas y cajas anteriores
    'ver_informes',
    'administrar_usuarios',
    'importar_datos',
  ],
  administracion: [
    'ver_costos',
    'editar_productos',
    'editar_precios',
    'ajustar_stock',
    'vender',
    'anular_ventas',
    'corregir_pago', // solo las del día
    'editar_clientes',
    'registrar_pagos',
    'cargar_gastos',
    'administrar_gastos', // anular y editar categorías
    'manejar_caja', // abrir y cerrar
    'administrar_caja', // entradas, salidas y cajas anteriores
  ],
  ventas_caja: ['vender', 'corregir_pago', 'registrar_pagos', 'cargar_gastos', 'manejar_caja'],
  reparto: ['vender', 'registrar_pagos'],
}

export function puedeVer(rol: RolUsuario | null | undefined, pantalla: Pantalla): boolean {
  return rol ? PANTALLAS[rol].includes(pantalla) : false
}

export function puede(rol: RolUsuario | null | undefined, accion: Accion): boolean {
  return rol ? ACCIONES[rol].includes(accion) : false
}

export const NOMBRE_ROL: Record<RolUsuario, string> = {
  superusuario: 'Superusuario',
  administracion: 'Administración',
  ventas_caja: 'Ventas, caja y gastos',
  reparto: 'Ventas y cobros',
}

export const DESCRIPCION_ROL: Record<RolUsuario, string> = {
  superusuario: 'Ve y hace todo en todas las sucursales, incluidos compras, traslados, ganancias, informes, usuarios y configuración.',
  administracion: 'Productos, ventas, cuentas corrientes, caja y gastos de su sucursal. Ve costos y cambia precios, pero no carga compras ni ve ganancias.',
  ventas_caja: 'Vende, cobra, corrige la forma de pago de las ventas del día, abre y cierra la caja y carga gastos en su sucursal. No ve costos, no cambia precios ni anula.',
  reparto: 'Solo vende y cobra en su sucursal. No ve costos, no cambia precios.',
}
