import { Banknote, Landmark, NotebookPen } from 'lucide-react'
import { NOMBRE_FORMA_PAGO, type FormaPago } from '@/tipos/supabase'

const ICONOS = { efectivo: Banknote, transferencia: Landmark, cuenta_corriente: NotebookPen } satisfies Record<FormaPago, unknown>

/** Tres botones grandes, para que la forma de pago se elija siempre a propósito. */
export function SelectorFormaPago({ valor, onElegir, excluir, etiqueta = 'Forma de pago' }: { valor: FormaPago | null; onElegir: (f: FormaPago) => void; excluir?: FormaPago; etiqueta?: string }) {
  const formas = (Object.keys(NOMBRE_FORMA_PAGO) as FormaPago[]).filter((f) => f !== excluir)
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-tinta-2">{etiqueta}</span>
      <div className={`grid gap-1.5 ${formas.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`} role="group" aria-label={etiqueta}>
        {formas.map((f) => {
          const Icono = ICONOS[f]
          const elegida = valor === f
          return (
            <button
              key={f}
              type="button"
              aria-pressed={elegida}
              onClick={() => onElegir(f)}
              className={`flex min-h-[62px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-[12.5px] leading-tight font-semibold transition ${elegida ? 'border-azul bg-azul text-white' : 'border-borde bg-white text-tinta hover:border-mudo'}`}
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
