import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSucursal } from '@/app/Sucursal'
import type { CompraVista, CompraItem, Lote, LotePorVencer, MotivoAjuste, MovimientoVista, TrasladoVista } from '@/tipos/supabase'
import { claves as clavesProductos } from '@/modulos/productos/api'

// Acceso a datos de stock y compras. Las escrituras pasan por funciones de
// Postgres: una compra o un ajuste es una sola transacción.

export const clavesStock = {
  compras: ['compras'] as const,
  compraItems: (id: string) => ['compra-items', id] as const,
  porVencer: ['lotes-por-vencer'] as const,
  movimientos: (productoId?: string | null) => ['movimientos', productoId ?? 'todos'] as const,
  traslados: ['traslados'] as const,
  lotes: (productoId: string) => ['lotes', productoId] as const,
}

export function useCompras(limite = 100) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesStock.compras, limite, sucursal],
    queryFn: async () => {
      let q = supabase.from('v_compras').select('*')
      if (sucursal) q = q.eq('sucursal_id', sucursal)
      const { data, error } = await q.order('creado_en', { ascending: false }).limit(limite)
      if (error) throw error
      return data as unknown as CompraVista[]
    },
  })
}

export function useCompraItems(compraId: string | null) {
  return useQuery({
    queryKey: clavesStock.compraItems(compraId ?? ''),
    enabled: Boolean(compraId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('compra_items')
        .select('*, productos(nombre, unidad_venta, unidades_por_bulto)')
        .eq('compra_id', compraId!)
      if (error) throw error
      return data as unknown as Array<CompraItem & { productos: { nombre: string; unidad_venta: string; unidades_por_bulto: number } | null }>
    },
  })
}

export function useLotesPorVencer() {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesStock.porVencer, sucursal],
    queryFn: async () => {
      let q = supabase.from('v_lotes_por_vencer').select('*')
      if (sucursal) q = q.eq('sucursal_id', sucursal)
      const { data, error } = await q
      if (error) throw error
      return data as unknown as LotePorVencer[]
    },
  })
}

export function useMovimientos(productoId?: string | null, limite = 300) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesStock.movimientos(productoId), limite, sucursal],
    queryFn: async () => {
      let q = supabase.from('v_movimientos_stock').select('*').order('id', { ascending: false }).limit(limite)
      if (productoId) q = q.eq('producto_id', productoId)
      if (sucursal) q = q.eq('sucursal_id', sucursal)
      const { data, error } = await q
      if (error) throw error
      return data as unknown as MovimientoVista[]
    },
  })
}

/** Lotes con stock de un producto en una sucursal (null = todas), en orden de salida: primero el que vence antes. */
export function useLotes(productoId: string | null, sucursal: string | null) {
  return useQuery({
    queryKey: [...clavesStock.lotes(productoId ?? ''), sucursal],
    enabled: Boolean(productoId),
    queryFn: async () => {
      let q = supabase.from('lotes').select('*').eq('producto_id', productoId!).gt('cantidad_disponible', 0)
      if (sucursal) q = q.eq('sucursal_id', sucursal)
      const { data, error } = await q
        .order('fecha_vencimiento', { ascending: true, nullsFirst: false })
        .order('creado_en', { ascending: true })
      if (error) throw error
      return data as Lote[]
    },
  })
}

function invalidarStock(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: clavesProductos.productos })
  void qc.invalidateQueries({ queryKey: ['precios-historial'] })
  void qc.invalidateQueries({ queryKey: clavesStock.compras })
  void qc.invalidateQueries({ queryKey: clavesStock.porVencer })
  void qc.invalidateQueries({ queryKey: clavesStock.traslados })
  void qc.invalidateQueries({ queryKey: ['movimientos'] })
  void qc.invalidateQueries({ queryKey: ['lotes'] })
  void qc.invalidateQueries({ queryKey: ['auditoria'] })
}

export interface ItemCompra {
  producto_id: string
  cantidad: number
  costo_unitario: number
  fecha_vencimiento: string | null
}

export function useRegistrarCompra() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { sucursal_id: string; proveedor_id: string | null; fecha: string; observaciones: string; items: ItemCompra[] }) => {
      const { data, error } = await supabase.rpc('registrar_compra', { p: p as never })
      if (error) throw error
      return data as string
    },
    onSuccess: () => invalidarStock(qc),
  })
}

export function useAjustarStock() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { sucursal_id: string; producto_id: string; cantidad: number; motivo: MotivoAjuste; nota: string; fecha_vencimiento?: string | null; lote_id?: string | null }) => {
      const { error } = await supabase.rpc('ajustar_stock', {
        p_producto_id: p.producto_id,
        p_cantidad: p.cantidad,
        p_motivo: p.motivo,
        p_nota: p.nota,
        p_fecha_vencimiento: p.fecha_vencimiento ?? undefined,
        p_lote_id: p.lote_id ?? undefined,
        p_sucursal_id: p.sucursal_id,
      })
      if (error) throw error
    },
    onSuccess: () => invalidarStock(qc),
  })
}

/** Historial de traslados. Con una sucursal elegida, los que salen de ella o llegan a ella. */
export function useTraslados(limite = 100) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesStock.traslados, limite, sucursal],
    queryFn: async () => {
      let q = supabase.from('v_traslados').select('*')
      if (sucursal) q = q.or(`origen_id.eq.${sucursal},destino_id.eq.${sucursal}`)
      const { data, error } = await q.order('numero', { ascending: false }).limit(limite)
      if (error) throw error
      return data as unknown as TrasladoVista[]
    },
  })
}

/** Devuelve el número del traslado. */
export function useTrasladarStock() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { origen_id: string; destino_id: string; nota: string; items: Array<{ producto_id: string; cantidad: number }> }) => {
      const { data, error } = await supabase.rpc('trasladar_stock', { p: p as never })
      if (error) throw error
      return data as number
    },
    onSuccess: () => invalidarStock(qc),
  })
}

/** Stock de arranque de una sucursal. Devuelve cuántos productos se cargaron. */
export function useCargarStockSucursal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { sucursal_id: string; items: Array<{ producto_id: string; cantidad: number; fecha_vencimiento: string | null }> }) => {
      const { data, error } = await supabase.rpc('cargar_stock_sucursal', { p: p as never })
      if (error) throw error
      return data as number
    },
    onSuccess: () => invalidarStock(qc),
  })
}
