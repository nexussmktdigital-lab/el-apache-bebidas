import type { Configuracion, VentaItem } from '@/tipos/supabase'

/** Renglón de venta con la marca y la categoría actuales del producto. */
export type VentaItemConMarca = VentaItem & { producto?: { marca: { nombre: string } | null; categoria: { nombre: string } | null } | null }

export const NOMBRE_BAGUEL = 'Fideos Baguel'

/**
 * Una venta que es toda de fideos Baguel sale con la marca Fideos Baguel.
 * Hace falta la categoría además de la marca: en la marca BAGUEL también hay harinas.
 * Con un solo producto de otra cosa, el comprobante es el del negocio.
 */
export function esSoloFideosBaguel(items: Pick<VentaItemConMarca, 'producto'>[]): boolean {
  return items.length > 0 && items.every((i) => es(i.producto?.marca?.nombre, 'BAGUEL') && es(i.producto?.categoria?.nombre, 'FIDEOS'))
}

const es = (valor: string | undefined, esperado: string) => valor?.trim().toUpperCase() === esperado

/** Nombre con el que sale el comprobante: en pantalla, impreso, en el PDF y por WhatsApp. */
export function nombreComprobante(items: Pick<VentaItemConMarca, 'producto'>[], conf: Pick<Configuracion, 'nombre_negocio'>): string {
  return esSoloFideosBaguel(items) ? NOMBRE_BAGUEL : conf.nombre_negocio
}
