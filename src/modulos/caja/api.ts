import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { CajaApertura, CajaMovimientoVista, CajaVista } from '@/tipos/supabase'

export const clavesCaja = { caja: ['caja'] as const }

/** La caja abierta, o null si está cerrada. Se actualiza sola porque venden varios a la vez. */
export function useCajaAbierta() {
  return useQuery({
    queryKey: [...clavesCaja.caja, 'abierta'],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('v_cajas').select('*').is('cerrada_en', null).maybeSingle()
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
  return useQuery({
    queryKey: [...clavesCaja.caja, 'cerradas'],
    enabled: activo,
    queryFn: async () => {
      const { data, error } = await supabase.from('v_cajas').select('*').not('cerrada_en', 'is', null).order('abierta_en', { ascending: false }).limit(90)
      if (error) throw error
      return data as unknown as CajaVista[]
    },
  })
}

export function useCajaApertura(activo: boolean) {
  return useQuery({
    queryKey: [...clavesCaja.caja, 'apertura'],
    enabled: activo,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('v_caja_apertura').select('*').maybeSingle()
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
  return useMutation({
    mutationFn: async (inicial: number) => {
      const { error } = await supabase.rpc('abrir_caja', { p_efectivo_inicial: inicial })
      if (error) throw error
    },
    onSettled: useInvalidar(),
  })
}

export function useMovimientoCaja() {
  return useMutation({
    mutationFn: async (p: { tipo: 'entrada' | 'salida'; monto: number; motivo: string }) => {
      const { error } = await supabase.rpc('movimiento_caja', { p_tipo: p.tipo, p_monto: p.monto, p_motivo: p.motivo })
      if (error) throw error
    },
    onSettled: useInvalidar(),
  })
}

export function useCerrarCaja() {
  return useMutation({
    mutationFn: async (p: { caja_id: string; contado: number; nota: string }) => {
      const { data, error } = await supabase.rpc('cerrar_caja', { p_caja_id: p.caja_id, p_efectivo_contado: p.contado, p_nota: p.nota })
      if (error) throw error
      return Number(data)
    },
    onSettled: useInvalidar(),
  })
}
