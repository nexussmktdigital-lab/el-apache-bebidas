import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSucursal } from '@/app/Sucursal'
import type { FormaPago, FormaVenta, VentaVista, VentasPorDia } from '@/tipos/supabase'
import type { Pagos } from './pago'
import { claves as clavesProductos } from '@/modulos/productos/api'
import type { VentaItemConMarca } from './marcaComprobante'

export const clavesVentas = {
  ventas: ['ventas'] as const,
  items: (id: string) => ['venta-items', id] as const,
  porDia: ['ventas-por-dia'] as const,
}

/** Ventas de un rango de días (AAAA-MM-DD, en hora de Córdoba). */
export function useVentas(desde: string, hasta: string) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesVentas.ventas, desde, hasta, sucursal],
    queryFn: async () => {
      let q = supabase.from('v_ventas').select('*').gte('dia', desde).lte('dia', hasta)
      if (sucursal) q = q.eq('sucursal_id', sucursal)
      const { data, error } = await q.order('fecha', { ascending: false })
      if (error) throw error
      return data as unknown as VentaVista[]
    },
  })
}

export function useVenta(id: string | null) {
  return useQuery({
    queryKey: ['venta', id ?? ''],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.from('v_ventas').select('*').eq('id', id!).single()
      if (error) throw error
      return data as unknown as VentaVista
    },
  })
}

export function useVentaItems(id: string | null) {
  return useQuery({
    queryKey: clavesVentas.items(id ?? ''),
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.from('venta_items').select('*, producto:productos(marca:marcas(nombre), categoria:categorias(nombre))').eq('venta_id', id!).order('descripcion')
      if (error) throw error
      return data as VentaItemConMarca[]
    },
  })
}

/** Una fila por día: la de la sucursal elegida o la suma de todas. */
export function useVentasPorDia(desde: string, hasta: string) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesVentas.porDia, desde, hasta, sucursal],
    queryFn: async () => {
      let q = supabase.from('v_ventas_por_dia').select('*').gte('dia', desde).lte('dia', hasta)
      if (sucursal) q = q.eq('sucursal_id', sucursal)
      const { data, error } = await q.order('dia')
      if (error) throw error
      return sumarPorDia(data as unknown as VentasPorDia[])
    },
  })
}

/** Junta las filas de un mismo día de varias sucursales. */
export function sumarPorDia(filas: VentasPorDia[]): VentasPorDia[] {
  const dias = new Map<string, VentasPorDia>()
  const mas = (a: number | null, b: number | null) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0))
  for (const f of filas) {
    const d = dias.get(f.dia)
    dias.set(f.dia, d ? { dia: f.dia, cantidad: d.cantidad + f.cantidad, ventas: d.ventas + f.ventas, costo: mas(d.costo, f.costo), ganancia: mas(d.ganancia, f.ganancia) } : f)
  }
  return [...dias.values()]
}

export function invalidarVentas(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: clavesVentas.ventas })
  void qc.invalidateQueries({ queryKey: clavesVentas.porDia })
  void qc.invalidateQueries({ queryKey: ['venta'] })
  void qc.invalidateQueries({ queryKey: clavesProductos.productos })
  void qc.invalidateQueries({ queryKey: ['movimientos'] })
  void qc.invalidateQueries({ queryKey: ['lotes'] })
  void qc.invalidateQueries({ queryKey: ['lotes-por-vencer'] })
  void qc.invalidateQueries({ queryKey: ['clientes'] })
  void qc.invalidateQueries({ queryKey: ['cc-movimientos'] })
  void qc.invalidateQueries({ queryKey: ['caja'] })
  void qc.invalidateQueries({ queryKey: ['auditoria'] })
}

export interface NuevaVenta {
  sucursal_id: string | null
  cliente_id: string | null
  forma_pago: FormaPago
  /** Cuánto paga con cada medio. Solo va si la forma es "combinado", y tiene que sumar el total. */
  pagos?: Pagos
  nota: string
  /** `precio`: precio a mano de ese renglón. Solo lo acepta el servidor si es el superusuario. */
  items: Array<{ producto_id: string; cantidad: number; precio?: number }>
  /** Total a mano: la diferencia con la suma de los renglones es descuento o recargo. Solo superusuario. */
  total?: number
}

export function useConfirmarVenta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: NuevaVenta) => {
      const { data, error } = await supabase.rpc('confirmar_venta', { p: p as never })
      if (error) throw error
      return data as string
    },
    onSuccess: () => invalidarVentas(qc),
  })
}

export function useCorregirFormaPago() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { venta_id: string; forma_pago: FormaVenta; motivo: string; cliente_id?: string; pagos?: Pagos }) => {
      const { error } = await supabase.rpc('corregir_forma_pago', { p_venta_id: p.venta_id, p_forma: p.forma_pago, p_motivo: p.motivo, p_cliente_id: p.cliente_id, ...(p.pagos ? { p_pagos: p.pagos } : {}) })
      if (error) throw error
    },
    onSuccess: () => invalidarVentas(qc),
  })
}

/** Ventas confirmadas que salieron "a definir" y todavía no tienen el pago cargado, de cualquier fecha. La más nueva primero. */
export function usePagosADefinir() {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesVentas.ventas, 'a_definir', sucursal],
    refetchInterval: 60_000,
    queryFn: async () => {
      let q = supabase.from('v_ventas').select('*').eq('forma_pago', 'a_definir').eq('estado', 'confirmada')
      if (sucursal) q = q.eq('sucursal_id', sucursal)
      const { data, error } = await q.order('fecha', { ascending: false })
      if (error) throw error
      return data as unknown as VentaVista[]
    },
  })
}

/** Carga cómo pagó una venta que salió "a definir". Recién ahí entra en la caja o en la cuenta corriente. */
export function useCargarPagoVenta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { venta_id: string; forma_pago: FormaVenta; cliente_id?: string; pagos?: Pagos }) => {
      const { error } = await supabase.rpc('cargar_pago_venta', { p_venta_id: p.venta_id, p_forma: p.forma_pago, p_cliente_id: p.cliente_id, ...(p.pagos ? { p_pagos: p.pagos } : {}) })
      if (error) throw error
    },
    onSuccess: () => invalidarVentas(qc),
  })
}

export function useAnularVenta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { venta_id: string; motivo: string }) => {
      const { error } = await supabase.rpc('anular_venta', { p_venta_id: p.venta_id, p_motivo: p.motivo })
      if (error) throw error
    },
    onSuccess: () => invalidarVentas(qc),
  })
}
