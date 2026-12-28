import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MessageCircle, Printer } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useSucursal } from '@/app/Sucursal'
import { Modal } from '@/componentes/Modal'
import { Impresion } from '@/componentes/Impresion'
import { Boton, Vacio } from '@/componentes/ui'
import type { Configuracion, ClienteVista } from '@/tipos/supabase'
import { enlaceWhatsApp } from '@/modulos/clientes/whatsapp'
import { telefonoWhatsApp } from '@/lib/formato'
import { useVenta, useVentaItems } from './api'
import { mensajeComprobante } from './whatsapp'
import { ContenidoComprobante, HojaComprobante } from './HojaComprobante'
import { nombreComprobante } from './marcaComprobante'
import { TicketComprobante } from './TicketComprobante'
import { guardarFormato, leerFormato, NOMBRE_FORMATO, paginaTicket, type FormatoComprobante } from './formatoComprobante'

/**
 * Comprobante interno de una venta: se imprime, se guarda como PDF desde el navegador o se manda por WhatsApp.
 * Se imprime en hoja A4 o en ticket de rollo, según lo que se eligió la última vez en este equipo.
 */
export function Comprobante({ ventaId, onCerrar }: { ventaId: string; onCerrar: () => void }) {
  const venta = useVenta(ventaId)
  const [formato, setFormato] = useState<FormatoComprobante>(leerFormato)
  const vistaTicket = useRef<HTMLDivElement>(null)
  const items = useVentaItems(ventaId)
  const conf = useQuery({
    queryKey: ['configuracion'],
    queryFn: async () => {
      const { data, error } = await supabase.from('configuracion').select('*').single()
      if (error) throw error
      return data as Configuracion
    },
  })
  const cliente = useQuery({
    queryKey: ['clientes', 'uno', venta.data?.cliente_id ?? ''],
    enabled: Boolean(venta.data?.cliente_id),
    queryFn: async () => {
      const { data, error } = await supabase.from('v_clientes').select('*').eq('id', venta.data!.cliente_id!).single()
      if (error) throw error
      return data as unknown as ClienteVista
    },
  })

  const listo = Boolean(venta.data && items.data && conf.data && (!venta.data?.cliente_id || cliente.data))
  const v = venta.data
  const { sucursales } = useSucursal()
  const sucursal = sucursales.find((s) => s.id === v?.sucursal_id) ?? sucursales[0]
  const telefono = cliente.data?.telefono ?? ''
  const nombre = conf.data && items.data ? nombreComprobante(items.data, conf.data) : ''
  const datos = listo ? { venta: v!, items: items.data!, conf: conf.data!, cliente: cliente.data ?? null, sucursal } : null

  function elegirFormato(f: FormatoComprobante) {
    setFormato(f)
    guardarFormato(f)
  }

  /**
   * El navegador propone el título de la página como nombre del PDF: que sea el del comprobante.
   * En ticket, además, la página mide lo que mide el ticket (ver paginaTicket). La regla va al final
   * del documento para pisar el tamaño A4 de index.css, y se saca al terminar de imprimir.
   */
  function imprimir() {
    const titulo = document.title
    document.title = `${nombre} - Comprobante ${String(v!.numero).padStart(6, '0')}`
    let pagina: HTMLStyleElement | null = null
    if (formato === 'ticket') {
      pagina = document.createElement('style')
      pagina.textContent = paginaTicket(vistaTicket.current?.offsetHeight ?? 0)
      document.body.appendChild(pagina)
    }
    window.addEventListener('afterprint', () => { document.title = titulo; pagina?.remove() }, { once: true })
    window.print()
  }

  return (
    <Modal
      titulo={v ? `Comprobante N.º ${String(v.numero).padStart(6, '0')}` : 'Comprobante'}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton onClick={onCerrar}>Cerrar</Boton>
          {listo && v!.estado !== 'anulada' && (
            <a href={enlaceWhatsApp(telefono, mensajeComprobante(v!, items.data!, { ...conf.data!, nombre_negocio: nombre }))} target="_blank" rel="noopener">
              <Boton variante="whatsapp"><MessageCircle size={16} /> Enviar por WhatsApp</Boton>
            </a>
          )}
          <Boton variante="primario" onClick={imprimir} disabled={!listo}>
            <Printer size={16} /> Imprimir o guardar PDF
          </Boton>
        </>
      }
    >
      {!listo && <Vacio>Cargando…</Vacio>}
      {datos && (
        <>
          <div className="mb-3 flex items-center justify-center gap-2 text-sm">
            <span className="text-tinta-2">Se imprime en</span>
            <div className="inline-flex overflow-hidden rounded-lg border border-borde" role="group" aria-label="Papel del comprobante">
              {(['hoja', 'ticket'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={formato === f}
                  onClick={() => elegirFormato(f)}
                  className={`px-3 py-1.5 font-semibold ${formato === f ? 'bg-azul text-white' : 'bg-white text-tinta-2 hover:bg-fondo'}`}
                >
                  {NOMBRE_FORMATO[f]}
                </button>
              ))}
            </div>
          </div>
          {formato === 'hoja' ? (
            <div className="mx-auto max-w-[560px] rounded-lg border border-borde p-4">
              <ContenidoComprobante {...datos} />
            </div>
          ) : (
            <div className="mx-auto w-fit max-w-full rounded-lg border border-borde">
              {/* El alto de esta vista es el largo con el que sale impreso. */}
              <div ref={vistaTicket}>
                <TicketComprobante {...datos} />
              </div>
            </div>
          )}
          <p className="mt-2 text-center text-xs text-tinta-2">
            {formato === 'hoja'
              ? 'Se imprime dos veces en la misma hoja: una mitad para el cliente y otra para el negocio.'
              : 'Sale una sola copia, para impresora de tickets con rollo de 80 mm. Este equipo va a seguir imprimiendo en ticket hasta que elijas Hoja A4.'}
          </p>
          {v!.estado !== 'anulada' && !telefonoWhatsApp(telefono) && (
            <p className="mt-1 text-center text-xs text-tinta-2">{v!.cliente ? 'Este cliente no tiene un teléfono válido cargado' : 'La venta no tiene cliente'}: al enviar por WhatsApp vas a elegir el contacto.</p>
          )}
          {/* Lo que se imprime, montado fuera de la ventana flotante. */}
          <Impresion>
            {formato === 'hoja' ? (
              <HojaComprobante {...datos} />
            ) : (
              <TicketComprobante {...datos} />
            )}
          </Impresion>
        </>
      )}
    </Modal>
  )
}
