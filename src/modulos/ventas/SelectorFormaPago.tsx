import { Banknote, Clock, Landmark, NotebookPen, Split } from 'lucide-react'
import { FORMAS_COBRO, NOMBRE_FORMA_PAGO, type FormaPago } from '@/tipos/supabase'

const ICONOS = { efectivo: Banknote, transferencia: Landmark, cuenta_corriente: NotebookPen, a_definir: Clock, combinado: Split } satisfies Record<FormaPago, unknown>

/**
 * Botones grandes, para que la forma de pago se elija siempre a propósito.
 * Sin `formas` ofrece las tres en que se cobra; "combinado" y "a definir" solo aparecen si se las pide.
 */
export function SelectorFormaPago({ valor, onElegir, excluir, formas = FORMAS_COBRO, etiqueta = 'Forma de pago' }: { valor: FormaPago | null; onElegir: (f: FormaPago) => void; excluir?: FormaPago; formas?: readonly FormaPago[]; etiqueta?: string }) {
  const opciones = formas.filter((f) => f !== excluir)
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-tinta-2">{etiqueta}</span>
      <div className={`grid gap-1.5 ${opciones.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`} role="group" aria-label={etiqueta}>
        {opciones.map((f, i) => {
          const Icono = ICONOS[f]
          const elegida = valor === f
          return (
            <button
              key={f}
              type="button"
              aria-pressed={elegida}
              onClick={() => onElegir(f)}
              className={`${opciones.length !== 3 && opciones.length % 2 === 1 && i === opciones.length - 1 ? 'col-span-2 ' : ''}flex min-h-[62px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-[12.5px] leading-tight font-semibold transition ${elegida ? 'border-azul bg-azul text-white' : 'border-borde bg-white text-tinta hover:border-mudo'}`}
            >
              <Icono size={18} />
              {NOMBRE_FORMA_PAGO[f]}
            </button>
          )
        })}
      </div>
    </div>
  )
}
