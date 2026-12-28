import { FORMAS_COBRO, NOMBRE_FORMA_PAGO } from '@/tipos/supabase'
import { aPesos, pesos } from '@/lib/formato'
import { leerCombinado, ponerElResto, type TextosCombinado } from './pago'

/**
 * Importes de un pago combinado: cuánto va en efectivo, por transferencia y a la cuenta corriente.
 * Tienen que sumar el total. "Poner el resto" completa lo que falta en ese medio.
 * `valores` son solo los dígitos escritos; los guarda quien lo usa para poder vaciarlos.
 */
export function PagoCombinado({ total, valores, onCambiar }: { total: number; valores: TextosCombinado; onCambiar: (v: TextosCombinado) => void }) {
  const { suma, resta } = leerCombinado(valores, total)
  return (
    <div className="rounded-lg border border-borde bg-fondo px-3 py-2" role="group" aria-label="Importes del pago combinado">
      <div className="mb-1.5 text-xs text-tinta-2">Cuánto paga con cada medio. Dejá vacío el que no usa.</div>
      <div className="flex flex-col gap-1.5">
        {FORMAS_COBRO.map((medio) => {
          const n = aPesos(valores[medio])
          return (
            <div key={medio} className="flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <div>{NOMBRE_FORMA_PAGO[medio]}</div>
                {resta > 0 && (
                  <button type="button" className="block text-[12px] text-azul hover:underline" onClick={() => onCambiar(ponerElResto(valores, medio, total))}>
                    Poner el resto
                  </button>
                )}
              </div>
              <span className="inline-flex shrink-0 items-baseline gap-1 font-semibold">
                $
                <input
                  inputMode="numeric"
                  aria-label={`Importe en ${NOMBRE_FORMA_PAGO[medio].toLowerCase()}`}
                  value={n == null ? '' : n.toLocaleString('es-AR')}
                  placeholder="0"
                  onChange={(e) => onCambiar({ ...valores, [medio]: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-[10ch] min-w-0 rounded-md border border-borde bg-white px-2 py-1 text-right text-base font-semibold focus:border-azul focus:outline-none"
                />
              </span>
            </div>
          )
        })}
      </div>
      <div role="status" className="mt-2 flex items-baseline justify-between gap-3 border-t border-borde pt-1.5 text-sm font-semibold">
        {suma === 0 ? (
          <span className="text-xs font-normal text-tinta-2">Tienen que sumar {pesos(total)}.</span>
        ) : resta === 0 ? (
          <span className="text-ok">Suma el total</span>
        ) : (
          <>
            <span className="text-mal">{resta > 0 ? 'Faltan' : 'Sobran'}</span>
            <span className="whitespace-nowrap text-mal">{pesos(Math.abs(resta))}</span>
          </>
        )}
      </div>
    </div>
  )
}
