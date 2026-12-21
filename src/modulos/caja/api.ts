import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSucursal } from '@/app/Sucursal'
import type { CajaApertura, CajaMovimientoVista, CajaVista } from '@/tipos/supabase'

export const clavesCaja = { caja: ['caja'] as const }

/** La caja abierta de la sucursal elegida, o null si está cerrada. Se actualiza sola porque venden varios a la vez. */
export function useCajaAbierta() {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesCaja.caja, 'abierta', sucursal],
    enabled: Boolean(sucursal),
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('v_cajas').select('*').eq('sucursal_id', sucursal!).is('cerrada_en', null).maybeSingle()
      if (error) throw error
      return data as unknown as CajaVista | null
    },
  })
}

export function useCajaMovimientos(cajaId: string | null) {
  return useQuery({
    queryKey: [...clavesCaja.caja, 'movimientos', cajaId ?? ''],
    enabled: Boolean(cajaId),
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('v_caja_movimientos').select('*').eq('caja_id', cajaId!).order('id', { ascending: false })
      if (error) throw error
      return data as unknown as CajaMovimientoVista[]
    },
  })
}

/** Las últimas cajas cerradas, la más nueva primero. */
export function useCajasCerradas(activo: boolean) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesCaja.caja, 'cerradas', sucursal],
    enabled: activo,
    queryFn: async () => {
      let q = supabase.from('v_cajas').select('*').not('cerrada_en', 'is', null)
      if (sucursal) q = q.eq('sucursal_id', sucursal)
      const { data, error } = await q.order('abierta_en', { ascending: false }).limit(90)
      if (error) throw error
      return data as unknown as CajaVista[]
    },
  })
}

export function useCajaApertura(activo: boolean) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: [...clavesCaja.caja, 'apertura', sucursal],
    enabled: activo && Boolean(sucursal),
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('v_caja_apertura').select('*').eq('sucursal_id', sucursal!).maybeSingle()
      if (error) throw error
      return data as unknown as CajaApertura | null
    },
  })
}

function useInvalidar() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: clavesCaja.caja })
    void qc.invalidateQueries({ queryKey: ['auditoria'] })
  }
}

export function useAbrirCaja() {
  const { id: sucursal } = useSucursal()
  return useMutation({
    mutationFn: async (inicial: number) => {
      const { error } = await supabase.rpc('abrir_caja', { p_efectivo_inicial: inicial, p_sucursal_id: sucursal ?? undefined })
      if (error) throw error
    },
    onSettled: useInvalidar(),
  })
}

export function useMovimientoCaja() {
  const { id: sucursal } = useSucursal()
  return useMutation({
    mutationFn: async (p: { tipo: 'entrada' | 'salida'; monto: number; motivo: string }) => {
      const { error } = await supabase.rpc('movimiento_caja', { p_tipo: p.tipo, p_monto: p.monto, p_motivo: p.motivo, p_sucursal_id: sucursal ?? undefined })
      if (error) throw error
    },
    onSettled: useInvalidar(),
  })
}

export function useCerrarCaja() {
  return useMutation({
    mutationFn: async (p: { caja_id: string; contado: number; queda: number; nota: string }) => {
      const { data, error } = await supabase.rpc('cerrar_caja', { p_caja_id: p.caja_id, p_efectivo_contado: p.contado, p_nota: p.nota, p_efectivo_queda: p.queda })
      if (error) throw error
      return Number(data)
    },
    onSettled: useInvalidar(),
  })
}
