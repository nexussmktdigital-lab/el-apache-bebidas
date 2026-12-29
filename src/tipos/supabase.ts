// Tipos de la base de datos.
// `supabase.gen.ts` se genera desde la base real con `npm run db:types` (no editar a mano).
// Acá van los alias cómodos que usa la interfaz.

import type { Database as DatabaseGen } from './supabase.gen'

export type Database = DatabaseGen
export type { Json } from './supabase.gen'

type Tablas = Database['public']['Tables']
type Vistas = Database['public']['Views']
type Enums = Database['public']['Enums']

export type RolUsuario = Enums['rol_usuario']
export type UnidadVenta = Enums['unidad_venta']

export type Perfil = Tablas['perfiles']['Row']
export type Configuracion = Tablas['configuracion']['Row']
export type Auditoria = Vistas['v_auditoria']['Row']

export type Categoria = Tablas['categorias']['Row']
export type Marca = Tablas['marcas']['Row']
export type Proveedor = Tablas['proveedores']['Row']
export type Producto = Tablas['productos']['Row']
export type ProductoCostos = Tablas['producto_costos']['Row']
export type PrecioHistorial = Tablas['precios_historial']['Row']

/** Fila de v_productos con la nulabilidad real: los costos son nulos para quien no puede verlos. */
export type ProductoVista = {
  id: string
  nombre: string
  codigo: string | null
  unidad_venta: UnidadVenta
  unidades_por_bulto: number
  categoria_id: string | null
  categoria: string | null
  marca_id: string | null
  marca: string | null
  proveedor_id: string | null
  proveedor: string | null
  stock_actual: number
  stock_minimo: number
  precio_venta: number
  activo: boolean
  stock_bajo: boolean
  costo_actual: number | null
  margen_pct: number | null
  precio_manual: number | null
  margen_pesos: number | null
  margen_real_pct: number | null
  bajo_costo: boolean | null
  actualizado_en: string
  vence_proximo: string | null
  precio_especial: number | null
  especial_bajo_costo: boolean | null
  /** Stock y mínimo de cada sucursal, por id. stock_actual y stock_minimo son los de la sucursal elegida, o el total. */
  stocks: Record<string, { actual: number; minimo: number; vence: string | null; iniciado?: boolean }>
}

// ---- Sucursales ----

export type Sucursal = Tablas['sucursales']['Row']

export type TrasladoVista = {
  id: string
  numero: number
  fecha: string
  origen_id: string
  origen: string
  destino_id: string
  destino: string
  nota: string
  usuario: string | null
  bultos: number
  items: Array<{ producto: string; unidad_venta: UnidadVenta; unidades_por_bulto: number; cantidad: number }>
}

export const NOMBRE_UNIDAD: Record<UnidadVenta, string> = {
  unidad: 'Unidad',
  pack: 'Pack',
  caja: 'Caja',
  cajon: 'Cajón',
}

/** "pack x6", "caja x12", "unidad" */
export function etiquetaUnidad(unidad: UnidadVenta, porBulto: number): string {
  if (unidad === 'unidad' || porBulto <= 1) return NOMBRE_UNIDAD[unidad].toLowerCase()
  return `${NOMBRE_UNIDAD[unidad].toLowerCase()} x${porBulto}`
}

// ---- Stock y compras ----

export type TipoMovimiento = Enums['tipo_movimiento']
export type MotivoAjuste = Enums['motivo_ajuste']
export type Compra = Tablas['compras']['Row']
export type CompraItem = Tablas['compra_items']['Row']
export type Lote = Tablas['lotes']['Row']

export type CompraVista = {
  id: string
  numero: number
  fecha: string
  proveedor_id: string | null
  proveedor: string | null
  total: number
  observaciones: string
  creado_en: string
  creado_por: string | null
  usuario: string | null
  items: number
  detalle: string | null
  sucursal_id: string
  sucursal: string
}

export type LotePorVencer = {
  lote_id: string
  producto_id: string
  producto: string
  unidad_venta: UnidadVenta
  unidades_por_bulto: number
  fecha_vencimiento: string
  cantidad_disponible: number
  costo_unitario: number
  dias: number
  sucursal_id: string
  sucursal: string
}

export type MovimientoVista = {
  id: number
  fecha: string
  producto_id: string
  producto: string
  unidad_venta: UnidadVenta
  unidades_por_bulto: number
  tipo: TipoMovimiento
  cantidad: number
  motivo_ajuste: MotivoAjuste | null
  nota: string
  referencia_id: string | null
  lote_id: string | null
  lote_vence: string | null
  usuario_id: string | null
  usuario: string | null
  sucursal_id: string
  sucursal: string
}

export const NOMBRE_TIPO_MOVIMIENTO: Record<TipoMovimiento, string> = {
  carga_inicial: 'Carga inicial',
  compra: 'Compra',
  venta: 'Venta',
  anulacion_venta: 'Anulación de venta',
  ajuste: 'Ajuste',
  traslado_salida: 'Traslado, sale',
  traslado_entrada: 'Traslado, entra',
}

export const NOMBRE_MOTIVO_AJUSTE: Record<MotivoAjuste, string> = {
  rotura: 'Rotura',
  vencido: 'Vencido',
  conteo: 'Conteo',
  otro: 'Otro',
}

// ---- Ventas y cuentas corrientes ----

export type FormaPago = Enums['forma_pago']
export type EstadoVenta = Enums['estado_venta']
export type TipoCc = Enums['tipo_cc']
export type Cliente = Tablas['clientes']['Row']
export type VentaItem = Tablas['venta_items']['Row']

export type EstadoCuenta = 'al_dia' | 'por_vencer' | 'vencida'

export type ClienteVista = {
  id: string
  nombre: string
  telefono: string
  direccion: string
  zona: string
  cuit: string
  notas: string
  activo: boolean
  saldo: number
  vence_el: string | null
  dias: number | null
  estado: EstadoCuenta
  ultimo_pago: string | null
  creado_en: string
  actualizado_en: string
  precio_especial: boolean
  cuenta_corriente: boolean
}

export type VentaVista = {
  id: string
  numero: number
  fecha: string
  dia: string
  cliente_id: string | null
  cliente: string | null
  forma_pago: FormaPago
  estado: EstadoVenta
  total: number
  vence_el: string | null
  nota: string
  anulada_en: string | null
  anulada_por: string | null
  motivo_anulacion: string | null
  creado_por: string | null
  usuario: string | null
  anulada_por_nombre: string | null
  items: number
  detalle: string | null
  costo_total: number | null
  ganancia: number | null
  forma_pago_anterior: FormaPago | null
  forma_pago_motivo: string | null
  forma_pago_corregida_en: string | null
  forma_pago_corregida_por_nombre: string | null
  sucursal_id: string
  sucursal: string
  /** Total cobrado menos la suma de los renglones, puesto a mano. Negativo: descuento. Positivo: recargo. */
  ajuste: number
  /** El superusuario cambió el precio de algún renglón o el total. */
  precio_a_mano: boolean
  /** Cuánto de la venta se pagó con cada medio. En una venta "a definir" los tres están en 0. */
  pago_efectivo: number
  pago_transferencia: number
  pago_cuenta_corriente: number
}

export type CcMovimientoVista = {
  id: number
  fecha: string
  cliente_id: string
  tipo: TipoCc
  importe: number
  venta_id: string | null
  venta_numero: number | null
  medio_pago: FormaPago | null
  vence_el: string | null
  nota: string
  usuario_id: string | null
  usuario: string | null
  saldo_acumulado: number
  /** Dónde se vendió o se cobró; los ajustes no tienen. */
  sucursal: string | null
}

export type VentasPorDia = { dia: string; cantidad: number; ventas: number; costo: number | null; ganancia: number | null }

export const NOMBRE_FORMA_PAGO: Record<FormaPago, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  cuenta_corriente: 'Cuenta corriente',
  a_definir: 'A definir',
  combinado: 'Combinado',
}

/** Las formas en que se cobra. "A definir" no es una: es una venta que salió sin saber cómo paga el cliente. */
export const FORMAS_COBRO = ['efectivo', 'transferencia', 'cuenta_corriente'] as const satisfies readonly FormaPago[]
export type FormaCobro = (typeof FORMAS_COBRO)[number]

/** Cómo puede quedar paga una venta: con un solo medio o combinando más de uno. */
export const FORMAS_VENTA = [...FORMAS_COBRO, 'combinado'] as const satisfies readonly FormaPago[]
export type FormaVenta = (typeof FORMAS_VENTA)[number]

export const NOMBRE_TIPO_CC: Record<TipoCc, string> = {
  saldo_inicial: 'Saldo inicial',
  venta: 'Venta',
  pago: 'Pago',
  anulacion_venta: 'Anulación de venta',
  ajuste: 'Ajuste',
}

// ---- Gastos e informes ----

export type GastoCategoria = Tablas['gasto_categorias']['Row']
export type Gasto = Tablas['gastos']['Row']

export type GastoVista = {
  id: string
  fecha: string
  monto: number
  categoria_id: string | null
  categoria: string | null
  medio_pago: FormaPago
  pagado_a: string
  detalle: string
  anulado: boolean
  anulado_motivo: string | null
  anulado_en: string | null
  anulado_por_nombre: string | null
  creado_en: string
  creado_por: string | null
  usuario: string | null
  sucursal_id: string
  sucursal: string
}

export type BalanceFila = {
  dia: string
  ventas_cantidad: number
  ventas: number
  costo: number
  ganancia_bruta: number
  gastos_cantidad: number
  gastos: number
  resultado: number
}

/** Una fila de `comisiones()`: lo que le toca a un empleado en el período. */
export type ComisionFila = {
  usuario_id: string
  nombre: string
  rol: RolUsuario
  activo: boolean
  sucursal_id: string
  sucursal: string
  /** null: no lleva comisión. */
  porcentaje: number | null
  /** Resultado de su sucursal en el período: ventas menos costo y gastos. */
  resultado: number
  comision: number
}

export type TopProducto = {
  producto_id: string
  producto: string
  unidad: string
  cantidad: number
  ventas: number
  ganancia: number | null
  stock_actual: number
  stock_bajo: boolean
}

export type VentasCategoria = { categoria: string; ventas: number; porcentaje: number }

// ---- Caja diaria ----

export type OrigenCaja = Enums['origen_caja']

/** Totales con signo: lo que sale viene en negativo. */
export type CajaVista = {
  id: string
  dia: string
  efectivo_inicial: number
  abierta_en: string
  abierta_por_nombre: string | null
  cerrada_en: string | null
  cerrada_por_nombre: string | null
  efectivo_contado: number | null
  diferencia: number | null
  nota_cierre: string
  esperado: number
  ventas: number
  devoluciones: number
  cobros: number
  gastos: number
  entradas: number
  salidas: number
  ventas_transferencia: number
  cobros_transferencia: number
  ventas_cuenta_corriente: number
  sucursal_id: string
  sucursal: string
  /** Efectivo que se sacó al cerrar. Lo contado menos esto es lo que quedó. */
  efectivo_retirado: number
}

export type CajaMovimientoVista = {
  id: number
  caja_id: string | null
  fecha: string
  origen: OrigenCaja
  medio: FormaPago
  importe: number
  motivo: string
  venta_id: string | null
  venta_numero: number | null
  cliente: string | null
  gasto_categoria: string | null
  gasto_pagado_a: string | null
  gasto_detalle: string | null
  usuario: string | null
}

/** Último cierre, para proponer con cuánto abrir. sin_caja: efectivo que se movió después, sin caja abierta. */
export type CajaApertura = { cerrada_en: string; efectivo_contado: number; efectivo_retirado: number; sin_caja: number }
