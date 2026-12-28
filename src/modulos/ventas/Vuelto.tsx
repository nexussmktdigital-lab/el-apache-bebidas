import { aPesos, pesos } from '@/lib/formato'
import { calcularVuelto } from './pago'

/**
 * Ayuda para cobrar en efectivo: se escribe con cuánto paga el cliente y dice el vuelto.
 * No se guarda ni sale en el comprobante, y no frena la venta si el importe no alcanza.
 * `total` es lo que se cobra en efectivo: toda la venta o, en un pago combinado, esa parte.
 * `texto` son solo los dígitos que se escribieron; lo guarda la pantalla de venta para
 * poder vaciarlo al confirmar.
 */
export function Vuelto({ total, texto, onCambiar, ayuda = 'Escribí con cuánto paga y te digo el vuelto.' }: { total: number; texto: string; onCambiar: (digitos: string) => void; ayuda?: string }) {
  const pagaCon = aPesos(texto)
  const r = calcularVuelto(total, pagaCon)
  return (
    <div className="rounded-lg border border-borde bg-fondo px-3 py-2">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="whitespace-nowrap text-tinta-2">Paga con</span>
        <span className="inline-flex items-baseline gap-1 font-semibold">
          $
          <input
            inputMode="numeric"
            aria-label="Con cuánto paga el cliente"
            value={pagaCon == null ? '' : pagaCon.toLocaleString('es-AR')}
            placeholder="0"
            onChange={(e) => onCambiar(e.target.value.replace(/\D/g, '').slice(0, 9))}
            onFocus={(e) => e.currentTarget.select()}
            className="w-[10ch] min-w-0 rounded-md border border-borde bg-white px-2 py-1 text-right text-base font-semibold focus:border-azul focus:outline-none"
          />
        </span>
      </label>
      <div role="status" className="mt-1.5 flex items-baseline justify-between gap-3">
        {r == null ? (
          <span className="text-xs text-tinta-2">{ayuda}</span>
        ) : r.tipo === 'falta' ? (
          <>
            <span className="text-sm font-semibold text-mal">Faltan</span>
            <span className="font-titulo text-[22px] font-semibold tracking-tight whitespace-nowrap text-mal">{pesos(r.importe)}</span>
          </>
        ) : (
          <>
            <span className="text-sm font-semibold">{r.tipo === 'justo' ? 'Pago justo, sin vuelto' : 'Vuelto'}</span>
            {r.tipo === 'vuelto' && <span className="font-titulo text-[22px] font-semibold tracking-tight whitespace-nowrap">{pesos(r.importe)}</span>}
          </>
        )}
      </div>
    </div>
  )
}
