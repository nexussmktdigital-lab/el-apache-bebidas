import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import { coincide } from '@/lib/buscar'

// Reemplaza a una lista desplegable larga: se tipea y se filtra al instante.
// Flechas para moverse, Enter para elegir, Escape para cerrar.

interface Props<T> {
  opciones: T[]
  clave: (o: T) => string
  /** Texto donde se busca (nombre, código, zona...). */
  texto: (o: T) => string
  /** Lo que se ve en el campo cuando ya hay algo elegido. */
  etiqueta: (o: T) => string
  /** Cómo se dibuja cada opción en la lista. */
  render?: (o: T) => ReactNode
  valor: string
  onElegir: (clave: string) => void
  placeholder?: string
  /** Texto cuando no hay nada elegido y se puede dejar vacío (ej. "Sin cliente"). */
  textoVacio?: string
  limite?: number
  autoFocus?: boolean
}

export function BuscadorLista<T>({ opciones, clave, texto, etiqueta, render, valor, onElegir, placeholder = 'Escribí para buscar', textoVacio, limite = 30, autoFocus }: Props<T>) {
  const [consulta, setConsulta] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const lista = useRef<HTMLUListElement>(null)
  const campo = useRef<HTMLInputElement>(null)

  const elegido = useMemo(() => opciones.find((o) => clave(o) === valor) ?? null, [opciones, valor, clave])
  const filtradas = useMemo(() => opciones.filter((o) => coincide(texto(o), consulta)).slice(0, limite), [opciones, consulta, texto, limite])

  function elegir(o: T | null) {
    onElegir(o ? clave(o) : '')
    setConsulta('')
    setAbierto(false)
    // Sale del campo: si se vuelve a tipear, arranca una búsqueda nueva y no se suma al nombre elegido.
    campo.current?.blur()
  }

  function mover(delta: number) {
    setAbierto(true)
    setActivo((a) => {
      const n = Math.max(0, Math.min(filtradas.length - 1, a + delta))
      lista.current?.children[n]?.scrollIntoView({ block: 'nearest' })
      return n
    })
  }

  return (
    <div className="relative min-w-0 flex-1">
      <Search size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-mudo" />
      <input
        ref={campo}
        className="w-full rounded-lg border border-borde bg-white py-[7px] pr-8 pl-8 text-sm text-tinta outline-none placeholder:text-mudo focus:border-azul focus:ring-2 focus:ring-azul-tinte"
        value={abierto ? consulta : elegido ? etiqueta(elegido) : ''}
        placeholder={elegido ? etiqueta(elegido) : (textoVacio ?? placeholder)}
        onFocus={() => {
          setAbierto(true)
          setActivo(0)
        }}
        onBlur={() => setAbierto(false)}
        onChange={(e) => {
          setConsulta(e.target.value)
          setActivo(0)
          setAbierto(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            mover(1)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            mover(-1)
          } else if (e.key === 'Enter') {
            if (abierto && filtradas[activo]) {
              e.preventDefault()
              elegir(filtradas[activo])
            }
          } else if (e.key === 'Escape') {
            setAbierto(false)
          }
        }}
        role="combobox"
        aria-expanded={abierto}
        aria-autocomplete="list"
        inputMode="search"
        autoComplete="off"
        autoFocus={autoFocus}
      />
      {elegido && !abierto && (
        <button type="button" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-mudo hover:text-tinta" onClick={() => elegir(null)} title={textoVacio ? `Volver a: ${textoVacio}` : 'Borrar'}>
          <X size={15} />
        </button>
      )}
      {abierto && (
        <ul ref={lista} role="listbox" className="absolute z-30 mt-1 max-h-[280px] w-full overflow-y-auto rounded-xl border border-borde bg-white py-1 shadow-tarjeta">
          {filtradas.length === 0 && <li className="px-3 py-2 text-sm text-mudo">No hay resultados con esa búsqueda.</li>}
          {filtradas.map((o, i) => (
            <li
              key={clave(o)}
              role="option"
              aria-selected={i === activo}
              className={`cursor-pointer px-3 py-1.5 text-sm ${i === activo ? 'bg-azul-tinte' : 'hover:bg-fondo'}`}
              onMouseDown={(e) => {
                e.preventDefault()
                elegir(o)
              }}
              onMouseEnter={() => setActivo(i)}
            >
              {render ? render(o) : etiqueta(o)}
            </li>
          ))}
          {filtradas.length === limite && <li className="px-3 py-1.5 text-xs text-mudo">Hay más resultados: seguí escribiendo para achicar la lista.</li>}
        </ul>
      )}
    </div>
  )
}
