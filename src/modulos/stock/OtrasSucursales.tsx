import { useSucursal } from '@/app/Sucursal'
import type { ProductoVista } from '@/tipos/supabase'

/** " · Liceo: 5": el stock de las otras sucursales; con todas elegidas, el de cada una. */
export function OtrasSucursales({ p, renglon }: { p: Pick<ProductoVista, 'stocks'>; renglon?: boolean }) {
  const { sucursales, id } = useSucursal()
  const texto = sucursales.filter((s) => s.id !== id).map((s) => `${s.nombre}: ${p.stocks[s.id]?.actual ?? 0}`).join(' · ')
  if (!texto) return null
  return renglon ? <small className="block font-normal text-mudo">{texto}</small> : <> · {texto}</>
}
