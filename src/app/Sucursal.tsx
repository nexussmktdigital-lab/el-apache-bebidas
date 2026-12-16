import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Aviso, Boton, Campo, PantallaCarga, Panel, Selector } from '@/componentes/ui'
import type { Sucursal } from '@/tipos/supabase'
import { usePerfil } from './AuthProvider'

interface Valor {
  sucursales: Sucursal[]
  /** Sucursal con la que se está trabajando; null = todas (solo el superusuario). */
  id: string | null
  /** Nombre para mostrar: el de la sucursal o "Todas las sucursales". */
  nombre: string
  /** El superusuario elige; el resto trabaja siempre en la suya. */
  elige: boolean
  elegir: (id: string | null) => void
}

const Ctx = createContext<Valor | null>(null)
const TODAS = 'todas'

export function SucursalProvider({ children }: { children: ReactNode }) {
  const perfil = usePerfil()
  const elige = perfil.rol === 'superusuario'
  const clave = `apache-sucursal-${perfil.id}`
  const [guardada, setGuardada] = useState<string | null>(() => {
    try {
      return localStorage.getItem(clave)
    } catch {
      return null
    }
  })
  const consulta = useQuery({
    queryKey: ['sucursales'],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('sucursales').select('*').order('principal', { ascending: false }).order('nombre')
      if (error) throw error
      return data as Sucursal[]
    },
  })

  const elegir = useCallback(
    (id: string | null) => {
      setGuardada(id ?? TODAS)
      try {
        localStorage.setItem(clave, id ?? TODAS)
      } catch {
        // Sin almacenamiento (modo privado): vale hasta recargar.
      }
    },
    [clave],
  )

  const valor = useMemo<Valor | null>(() => {
    const sucursales = consulta.data
    if (!sucursales?.length) return null
    // Sin nada elegido, o si lo guardado ya no existe, arranca en la principal.
    const elegida = guardada === TODAS ? null : (sucursales.find((s) => s.id === guardada) ?? sucursales[0]).id
    const id = elige ? elegida : perfil.sucursal_id
    return { sucursales, id, nombre: sucursales.find((s) => s.id === id)?.nombre ?? 'Todas las sucursales', elige, elegir }
  }, [consulta.data, guardada, elige, perfil.sucursal_id, elegir])

  if (consulta.isLoading) return <PantallaCarga />
  if (!valor) {
    return (
      <div className="mx-auto max-w-md p-6">
        <Aviso tono="mal">No pudimos cargar las sucursales. Revisá internet y probá de nuevo.</Aviso>
        <Boton onClick={() => void consulta.refetch()} cargando={consulta.isFetching}>Reintentar</Boton>
      </div>
    )
  }
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

export function useSucursal(): Valor {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSucursal debe usarse dentro de SucursalProvider')
  return v
}

/** Selector del encabezado, solo para quien puede elegir. */
export function SelectorSucursal() {
  const { sucursales, id, elige, elegir } = useSucursal()
  if (!elige) return null
  return (
    <Selector value={id ?? TODAS} onChange={(e) => elegir(e.target.value === TODAS ? null : e.target.value)} aria-label="Sucursal" title="Sucursal" className="max-w-[128px] font-semibold md:max-w-none">
      {sucursales.map((s) => (
        <option key={s.id} value={s.id}>{s.nombre}</option>
      ))}
      <option value={TODAS}>Todas</option>
    </Selector>
  )
}

/** Con "Todas" elegida no se puede operar: pide una sucursal concreta. */
export function PedirSucursal({ titulo, para }: { titulo: string; para: string }) {
  const { sucursales, elegir } = useSucursal()
  return (
    <Panel titulo={titulo}>
      <p className="mb-3 text-sm text-tinta-2">Estás viendo todas las sucursales. Elegí en cuál querés {para}:</p>
      <div className="flex flex-wrap gap-2">
        {sucursales.map((s) => (
          <Boton key={s.id} variante="primario" onClick={() => elegir(s.id)}>{s.nombre}</Boton>
        ))}
      </div>
    </Panel>
  )
}

/**
 * Sucursal para un formulario corto. Si ya hay una elegida es esa y `campo` es null;
 * con "Todas", `campo` es el selector que hay que mostrar en el formulario.
 */
export function useSucursalDeFormulario(etiqueta = 'Sucursal'): { id: string | null; campo: ReactNode } {
  const { sucursales, id } = useSucursal()
  const [elegida, setElegida] = useState('')
  if (id) return { id, campo: null }
  return {
    id: elegida || null,
    campo: (
      <Campo etiqueta={etiqueta}>
        <Selector value={elegida} onChange={(e) => setElegida(e.target.value)}>
          <option value="">Elegí</option>
          {sucursales.map((s) => (
            <option key={s.id} value={s.id}>{s.nombre}</option>
          ))}
        </Selector>
      </Campo>
    ),
  }
}
