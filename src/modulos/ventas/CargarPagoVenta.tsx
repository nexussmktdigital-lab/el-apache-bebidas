import { useState } from 'react'
import { fechaHora, pesos } from '@/lib/formato'
import { FORMAS_VENTA, NOMBRE_FORMA_PAGO, type ClienteVista, type FormaPago, type VentaVista } from '@/tipos/supabase'
import { Aviso, Boton, Campo } from '@/componentes/ui'
import { Modal } from '@/componentes/Modal'
import { BuscadorLista } from '@/componentes/BuscadorLista'
import { useAvisar } from '@/componentes/Toast'
import { mensajeError } from '@/modulos/productos/api'
import { useCajaAbierta } from '@/modulos/caja/api'
import { useCargarPagoVenta } from './api'
import { COMBINADO_VACIO, destinoDelPago, leerCombinado, textoPagos, type TextosCombinado } from './pago'
import { PagoCombinado } from './PagoCombinado'
import { SelectorFormaPago } from './SelectorFormaPago'

/** Carga cómo pagó una venta que salió "a definir". Recién ahí entra en la caja o en la cuenta corriente. */
export function CargarPagoVenta({ venta, clientes, onCerrar }: { venta: VentaVista; clientes: ClienteVista[]; onCerrar: () => void }) {
  const cargar = useCargarPagoVenta()
  const caja = useCajaAbierta()
  const avisar = useAvisar()
  const [forma, setForma] = useState<FormaPago | null>(null)
  const [clienteId, setClienteId] = useState('')
  const [combinado, setCombinado] = useState<TextosCombinado>(COMBINADO_VACIO)
  const [error, setError] = useState<string | null>(null)

  const reparto = leerCombinado(combinado, venta.total)
  // Lo que va a quedar debiendo el cliente por esta venta.
  const parteCuenta = forma === 'cuenta_corriente' ? venta.total : forma === 'combinado' ? reparto.pagos.cuenta_corriente : 0
  const pideCliente = (forma === 'cuenta_corriente' || parteCuenta > 0) && !venta.cliente_id
  const nombre = venta.cliente ?? clientes.find((c) => c.id === clienteId)?.nombre ?? null
  const cajaCerrada = caja.isSuccess && !caja.data

  function confirmar() {
    if (!forma || forma === 'a_definir') return setError('Elegí cómo pagó: efectivo, transferencia, cuenta corriente o combinado.')
    if (forma === 'combinado' && reparto.error) return setError(reparto.error)
    if (pideCliente && !clienteId) return setError('Elegí el cliente de la cuenta corriente.')
    if (forma === 'cuenta_corriente' && venta.total === 0) return setError('Una venta en cuenta corriente no puede quedar en $ 0.')
    setError(null)
    cargar.mutate(
      { venta_id: venta.id, forma_pago: forma, cliente_id: pideCliente ? clienteId : undefined, pagos: forma === 'combinado' ? reparto.pagos : undefined },
      {
        onSuccess: () => {
          avisar(`Venta N.º ${venta.numero}: pago cargado, ${forma === 'combinado' ? textoPagos(reparto.pagos) : `${NOMBRE_FORMA_PAGO[forma].toLowerCase()} por ${pesos(venta.total)}`}`, 'ok')
          onCerrar()
        },
        onError: (e) => setError(mensajeError(e)),
      },
    )
  }

  return (
    <Modal
      titulo={`Cargar el pago · venta N.º ${venta.numero}`}
      onCerrar={onCerrar}
      ancho="sm"
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={confirmar} cargando={cargar.isPending}>Cargar pago</Boton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-sm text-tinta-2">
          {venta.detalle} · <b className="text-tinta">{pesos(venta.total)}</b>{venta.cliente ? ` · ${venta.cliente}` : ' · Sin cliente'}
          <div className="mt-1">Salió el {fechaHora(venta.fecha)} con el pago a definir.</div>
        </div>
        <SelectorFormaPago etiqueta="¿Cómo pagó?" formas={FORMAS_VENTA} valor={forma} onElegir={(f) => { setError(null); setForma(f) }} />
        {forma === 'combinado' && <PagoCombinado total={venta.total} valores={combinado} onCambiar={(v) => { setError(null); setCombinado(v) }} />}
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
        {forma && forma !== 'cuenta_corriente' && forma !== 'combinado' && <Aviso tono={forma === 'efectivo' && cajaCerrada ? 'aviso' : 'ok'}>{destinoDelPago(forma, cajaCerrada)}</Aviso>}
        {forma === 'combinado' && reparto.pagos.efectivo > 0 && <Aviso tono={cajaCerrada ? 'aviso' : 'ok'}>{destinoDelPago('efectivo', cajaCerrada)}</Aviso>}
        {(forma === 'cuenta_corriente' || parteCuenta > 0) && (
          <Aviso tono="aviso">
            {nombre ? <>Se suman <b>{pesos(parteCuenta)}</b> a la deuda de <b>{nombre}</b>.</> : 'Se suma a la cuenta corriente del cliente que elijas.'} El plazo corre desde el día de la venta.
          </Aviso>
        )}
        <div className="text-xs text-tinta-2">El número, la fecha, los precios y el stock de la venta no cambian. Si después hay que cambiarlo, se usa Corregir.</div>
        {error && <div className="rounded-lg bg-mal-tinte px-3 py-2 text-[13px] text-mal">{error}</div>}
      </div>
    </Modal>
  )
}
