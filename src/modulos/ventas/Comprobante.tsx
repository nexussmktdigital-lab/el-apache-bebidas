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

/** Comprobante interno de una venta: se imprime, se guarda como PDF desde el navegador o se manda por WhatsApp. */
export function Comprobante({ ventaId, onCerrar }: { ventaId: string; onCerrar: () => void }) {
  const venta = useVenta(ventaId)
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

  /** El navegador propone el título de la página como nombre del PDF: que sea el del comprobante. */
  function imprimir() {
    const titulo = document.title
    document.title = `${nombre} - Comprobante ${String(v!.numero).padStart(6, '0')}`
    window.addEventListener('afterprint', () => { document.title = titulo }, { once: true })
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
      {listo && (
        <>
          <div className="mx-auto max-w-[560px] rounded-lg border border-borde p-4">
            <ContenidoComprobante venta={v!} items={items.data!} conf={conf.data!} cliente={cliente.data ?? null} sucursal={sucursal} />
          </div>
          <p className="mt-2 text-center text-xs text-tinta-2">Se imprime dos veces en la misma hoja: una mitad para el cliente y otra para el negocio.</p>
          {v!.estado !== 'anulada' && !telefonoWhatsApp(telefono) && (
            <p className="mt-1 text-center text-xs text-tinta-2">{v!.cliente ? 'Este cliente no tiene un teléfono válido cargado' : 'La venta no tiene cliente'}: al enviar por WhatsApp vas a elegir el contacto.</p>
          )}
          {/* Lo que se imprime, montado fuera de la ventana flotante. */}
          <Impresion>
            <HojaComprobante venta={v!} items={items.data!} conf={conf.data!} cliente={cliente.data ?? null} sucursal={sucursal} />
          </Impresion>
        </>
      )}
    </Modal>
  )
}
