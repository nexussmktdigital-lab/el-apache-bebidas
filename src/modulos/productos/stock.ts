import type { ProductoVista } from '@/tipos/supabase'

type ConStock = Pick<ProductoVista, 'stock_actual' | 'stock_minimo' | 'stock_bajo' | 'vence_proximo' | 'stocks'>

/** El producto con el stock, el mínimo y los avisos de una sucursal. Sin sucursal queda como viene: el total. */
export function enSucursal<T extends ConStock>(p: T, sucursalId: string | null): T {
  if (!sucursalId) return p
  const s = p.stocks[sucursalId] ?? { actual: 0, minimo: 0, vence: null }
  return { ...p, stock_actual: s.actual, stock_minimo: s.minimo, stock_bajo: s.minimo > 0 && s.actual <= s.minimo, vence_proximo: s.vence }
}

/** Stock a precio de costo de los productos activos. */
export function valorStock(productos: Pick<ProductoVista, 'activo' | 'stock_actual' | 'costo_actual'>[]): { productos: number; valor_costo: number } {
  const activos = productos.filter((p) => p.activo)
  return { productos: activos.length, valor_costo: activos.reduce((t, p) => t + p.stock_actual * (p.costo_actual ?? 0), 0) }
}
