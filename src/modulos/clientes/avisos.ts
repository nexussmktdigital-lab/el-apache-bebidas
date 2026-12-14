import type { ClienteVista } from '@/tipos/supabase'

/** Cuentas que piden atención: vencidas primero, después las que vencen antes. */
export function cuentasConAviso<T extends Pick<ClienteVista, 'saldo' | 'estado' | 'vence_el'>>(clientes: T[]): T[] {
  return clientes
    .filter((c) => c.saldo > 0 && c.estado !== 'al_dia')
    .sort((a, b) => {
      if ((a.estado === 'vencida') !== (b.estado === 'vencida')) return a.estado === 'vencida' ? -1 : 1
      return (a.vence_el ?? '9').localeCompare(b.vence_el ?? '9')
    })
}

/** El aviso se abre solo una vez por día y por persona. */
export function claveAvisoDelDia(usuarioId: string): string {
  return `apache-avisos-vistos-${usuarioId}`
}
