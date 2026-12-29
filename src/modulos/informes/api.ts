import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useSucursal } from '@/app/Sucursal'
import type { BalanceFila, ComisionFila, TopProducto, VentasCategoria } from '@/tipos/supabase'

/** sucursal null = consolidado de todas. */
function consultaBalance(desde: string, hasta: string, sucursal: string | null, habilitado: boolean) {
  return {
    queryKey: ['balance', desde, hasta, sucursal],
    enabled: habilitado && desde <= hasta,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('balance', { p_desde: desde, p_hasta: hasta, p_sucursal_id: sucursal ?? undefined })
      if (error) throw error
      return data as unknown as BalanceFila[]
    },
  }
}

export function useBalance(desde: string, hasta: string, habilitado = true) {
  const { id } = useSucursal()
  return useQuery(consultaBalance(desde, hasta, id, habilitado))
}

/** Totales de cada sucursal para compararlas, o null mientras carga. Solo con todas elegidas. */
export function useBalancePorSucursal(desde: string, hasta: string) {
  const { id, sucursales } = useSucursal()
  const consultas = useQueries({ queries: sucursales.map((s) => consultaBalance(desde, hasta, s.id, id === null)) })
  if (id !== null || consultas.some((c) => !c.data)) return null
  return sucursales.map((s, i) => ({ id: s.id, nombre: s.nombre, total: totalizar(consultas[i].data!) }))
}

export function useMasVendidos(desde: string, hasta: string, limite = 5) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: ['mas-vendidos', desde, hasta, limite, sucursal],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('productos_mas_vendidos', { p_desde: desde, p_hasta: hasta, p_limite: limite, p_sucursal_id: sucursal ?? undefined })
      if (error) throw error
      return data as unknown as TopProducto[]
    },
  })
}

export function useVentasPorCategoria(desde: string, hasta: string) {
  const { id: sucursal } = useSucursal()
  return useQuery({
    queryKey: ['ventas-por-categoria', desde, hasta, sucursal],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('ventas_por_categoria', { p_desde: desde, p_hasta: hasta, p_sucursal_id: sucursal ?? undefined })
      if (error) throw error
      return data as unknown as VentasCategoria[]
    },
  })
}

// ---------- Comisiones (solo el superusuario)

/** Comisión de cada empleado en el período: su porcentaje sobre el resultado de su sucursal. */
export function useComisiones(desde: string, hasta: string) {
  return useQuery({
    queryKey: ['comisiones', desde, hasta],
    enabled: desde <= hasta,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('comisiones', { p_desde: desde, p_hasta: hasta })
      if (error) throw error
      return data as unknown as ComisionFila[]
    },
  })
}

/** Pone o cambia el porcentaje de un empleado; con null se lo saca. */
export function useGuardarComision() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { usuario_id: string; porcentaje: number | null }) => {
      const { error } = await supabase.rpc('guardar_comision', { p_usuario_id: p.usuario_id, p_porcentaje: p.porcentaje })
      if (error) throw error
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['comisiones'] })
      void qc.invalidateQueries({ queryKey: ['auditoria'] })
    },
  })
}

/**
 * Lo que se escribió en el porcentaje ("3", "2,5", "2.5 %") → número.
 * Vacío o cero es null: ese empleado no lleva comisión.
 */
export function leerPorcentaje(texto: string): { valor: number | null; error: string | null } {
  const limpio = texto.trim().replace(/\s*%$/, '').replace(',', '.')
  if (limpio === '') return { valor: null, error: null }
  const mal = { valor: null, error: 'Escribí un porcentaje entre 0 y 100, con hasta dos decimales.' }
  if (!/^\d{1,3}(\.\d{0,2})?$/.test(limpio)) return mal
  const n = Number(limpio)
  if (!Number.isFinite(n) || n > 100) return mal
  return { valor: n === 0 ? null : n, error: null }
}

/** 2.5 → "2,5"; 3 → "3". Hasta dos decimales, como se guarda. */
export function textoPorcentaje(n: number | null | undefined): string {
  return n == null ? '' : n.toLocaleString('es-AR', { maximumFractionDigits: 2, useGrouping: false })
}

/** Suma de las comisiones de una lista. */
export function totalComisiones(filas: Array<{ comision: number }>): number {
  return filas.reduce((t, f) => t + f.comision, 0)
}

/** Suma de filas del balance. */
export function totalizar(filas: BalanceFila[]): Omit<BalanceFila, 'dia'> {
  return filas.reduce(
    (t, f) => ({
      ventas_cantidad: t.ventas_cantidad + f.ventas_cantidad,
      ventas: t.ventas + f.ventas,
      costo: t.costo + f.costo,
      ganancia_bruta: t.ganancia_bruta + f.ganancia_bruta,
      gastos_cantidad: t.gastos_cantidad + f.gastos_cantidad,
      gastos: t.gastos + f.gastos,
      resultado: t.resultado + f.resultado,
    }),
    { ventas_cantidad: 0, ventas: 0, costo: 0, ganancia_bruta: 0, gastos_cantidad: 0, gastos: 0, resultado: 0 },
  )
}

/** Agrupa las filas diarias por mes (AAAA-MM). */
export function porMes(filas: BalanceFila[]): BalanceFila[] {
  const m = new Map<string, BalanceFila>()
  for (const f of filas) {
    const clave = f.dia.slice(0, 7)
    const acum = m.get(clave) ?? { dia: clave, ventas_cantidad: 0, ventas: 0, costo: 0, ganancia_bruta: 0, gastos_cantidad: 0, gastos: 0, resultado: 0 }
    acum.ventas_cantidad += f.ventas_cantidad
    acum.ventas += f.ventas
    acum.costo += f.costo
    acum.ganancia_bruta += f.ganancia_bruta
    acum.gastos_cantidad += f.gastos_cantidad
    acum.gastos += f.gastos
    acum.resultado += f.resultado
    m.set(clave, acum)
  }
  return [...m.values()]
}

// ---------- Comparación de períodos

const DIA = 86_400_000
const aFecha = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
const aISO = (t: number) => new Date(t).toISOString().slice(0, 10)
const ultimoDia = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate() // m: 1-12

/** Cantidad de días entre dos fechas, contando las dos. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aFecha(hasta) - aFecha(desde)) / DIA) + 1
}

/** Corre una fecha n días (n negativo para atrás). */
export function sumarDias(iso: string, n: number): string {
  return aISO(aFecha(iso) + n * DIA)
}

/**
 * Período con el que se compara "el período anterior":
 * - si arranca el 1 de un mes y termina en ese mismo mes, los mismos días del mes anterior
 *   (el mes anterior completo si el período llega a fin de mes);
 * - si arranca el 1 de enero y termina en ese año, los mismos días del año anterior;
 * - si no, la misma cantidad de días justo antes.
 */
export function periodoAnterior(desde: string, hasta: string): { desde: string; hasta: string } {
  const [y1, m1, d1] = desde.split('-').map(Number)
  const [y2, m2, d2] = hasta.split('-').map(Number)
  const pad = (n: number) => String(n).padStart(2, '0')
  if (d1 === 1 && y1 === y2 && m1 === m2) {
    const ya = m1 === 1 ? y1 - 1 : y1
    const ma = m1 === 1 ? 12 : m1 - 1
    const fin = d2 === ultimoDia(y2, m2) ? ultimoDia(ya, ma) : Math.min(d2, ultimoDia(ya, ma))
    return { desde: `${ya}-${pad(ma)}-01`, hasta: `${ya}-${pad(ma)}-${pad(fin)}` }
  }
  if (d1 === 1 && m1 === 1 && y1 === y2) {
    const fin = Math.min(d2, ultimoDia(y1 - 1, m2))
    return { desde: `${y1 - 1}-01-01`, hasta: `${y1 - 1}-${pad(m2)}-${pad(fin)}` }
  }
  const n = diasEntre(desde, hasta)
  return { desde: sumarDias(desde, -n), hasta: sumarDias(desde, -1) }
}

/** Período que empieza en otra fecha elegida, con la misma cantidad de días. */
export function periodoDesde(inicio: string, desde: string, hasta: string): { desde: string; hasta: string } {
  return { desde: inicio, hasta: sumarDias(inicio, diasEntre(desde, hasta) - 1) }
}

/** Variación porcentual contra el período comparado; null si antes era 0. */
export function variacion(ahora: number, antes: number): number | null {
  if (antes === 0) return null
  return ((ahora - antes) / Math.abs(antes)) * 100
}
