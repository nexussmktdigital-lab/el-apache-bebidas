import { useState } from 'react'
import { pesos } from '@/lib/formato'
import { NOMBRE_FORMA_PAGO, type ClienteVista, type FormaPago, type VentaVista } from '@/tipos/supabase'
import { Aviso, Boton, Campo, Entrada } from '@/componentes/ui'
import { Modal } from '@/componentes/Modal'
import { BuscadorLista } from '@/componentes/BuscadorLista'
import { useAvisar } from '@/componentes/Toast'
import { mensajeError } from '@/modulos/productos/api'
import { useCorregirFormaPago } from './api'
import { SelectorFormaPago } from './SelectorFormaPago'

/** Cambia la forma de pago de una venta ya confirmada. La deuda del cliente la acomoda el servidor. */
export function CorregirFormaPago({ venta, clientes, onCerrar }: { venta: VentaVista; clientes: ClienteVista[]; onCerrar: () => void }) {
  const corregir = useCorregirFormaPago()
  const avisar = useAvisar()
  const [forma, setForma] = useState<FormaPago | null>(null)
  const [clienteId, setClienteId] = useState('')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)

  const pideCliente = forma === 'cuenta_corriente' && !venta.cliente_id
  const nombre = venta.cliente ?? clientes.find((c) => c.id === clienteId)?.nombre ?? null
  const saldo = clientes.find((c) => c.id === venta.cliente_id)?.saldo ?? null
  const quedaAFavor = venta.forma_pago === 'cuenta_corriente' && saldo != null && saldo < venta.total

  function confirmar() {
    if (!forma) return setError('Elegí la forma de pago correcta.')
    if (pideCliente && !clienteId) return setError('Elegí el cliente de la cuenta corriente.')
    if (!motivo.trim()) return setError('Escribí el motivo de la corrección.')
    setError(null)
    corregir.mutate(
      { venta_id: venta.id, forma_pago: forma, motivo: motivo.trim(), cliente_id: pideCliente ? clienteId : undefined },
      {
        onSuccess: () => {
          avisar(`Venta N.º ${venta.numero}: ahora es ${NOMBRE_FORMA_PAGO[forma].toLowerCase()}`, 'ok')
          onCerrar()
        },
        onError: (e) => setError(mensajeError(e)),
      },
    )
  }

  return (
    <Modal
      titulo={`Corregir forma de pago · venta N.º ${venta.numero}`}
      onCerrar={onCerrar}
      ancho="sm"
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={confirmar} cargando={corregir.isPending}>Corregir</Boton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-sm text-tinta-2">
          {venta.detalle} · <b className="text-tinta">{pesos(venta.total)}</b>{venta.cliente ? ` · ${venta.cliente}` : ' · Sin cliente'}
          <div className="mt-1">Ahora figura en <b className="text-tinta">{NOMBRE_FORMA_PAGO[venta.forma_pago].toLowerCase()}</b>.</div>
        </div>
        <SelectorFormaPago etiqueta="Cambiar a" valor={forma} onElegir={(f) => { setError(null); setForma(f) }} excluir={venta.forma_pago} />
        {pideCliente && (
          <Campo etiqueta="Cliente">
            <BuscadorLista
              opciones={clientes}
              clave={(c) => c.id}
              texto={(c) => `${c.nombre} ${c.zona} ${c.direccion} ${c.telefono}`}
              etiqueta={(c) => `${c.nombre}${c.zona ? ` · ${c.zona}` : ''}`}
              valor={clienteId}
              onElegir={setClienteId}
            />
          </Campo>
        )}
        {forma === 'cuenta_corriente' && nombre && <Aviso tono="aviso">Se suman <b>{pesos(venta.total)}</b> a la deuda de <b>{nombre}</b>.</Aviso>}
        {forma && forma !== 'cuenta_corriente' && venta.forma_pago === 'cuenta_corriente' && (
          <Aviso tono="aviso">
            Se descuentan <b>{pesos(venta.total)}</b> de la deuda de <b>{nombre}</b>.
            {quedaAFavor && <> Hoy debe {pesos(saldo)}: si ya pagó esta venta, va a quedar con saldo a favor.</>}
          </Aviso>
        )}
        <Campo etiqueta="Motivo">
          <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: se cargó como contado por error" />
        </Campo>
        <div className="text-xs text-tinta-2">El número, la fecha, los precios y el stock de la venta no cambian.</div>
        {error && <div className="rounded-lg bg-mal-tinte px-3 py-2 text-[13px] text-mal">{error}</div>}
      </div>
    </Modal>
  )
}
