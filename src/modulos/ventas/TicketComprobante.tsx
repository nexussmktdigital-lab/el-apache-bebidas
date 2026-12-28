import { fechaHora, fecha, pesos } from '@/lib/formato'
import { pagoEnComprobante, pagosDeVenta } from './pago'
import { nombreComprobante } from './marcaComprobante'
import type { DatosComprobante } from './HojaComprobante'

/**
 * Comprobante para impresora de tickets (rollo de 80 mm).
 * Una sola columna y una sola copia. Todo en negro y sin logo: estas impresoras
 * no tienen grises y las imágenes salen punteadas. El largo de la página es el
 * del contenido (paginaTicket); el ancho, el de .ticket-comprobante en index.css.
 */
export function TicketComprobante({ venta: v, items, conf: c, cliente, sucursal }: DatosComprobante) {
  const nombre = nombreComprobante(items, c)
  return (
    <div className="ticket-comprobante">
      <div className="text-center">
        <div className="text-[17px] font-bold uppercase leading-tight">{nombre}</div>
        {c.comprobante_mostrar_datos && (
          <>
            <div>Sucursal {sucursal.nombre}</div>
            {sucursal.direccion && <div>{sucursal.direccion}</div>}
            {sucursal.telefono && <div>Tel. {sucursal.telefono}</div>}
            {c.cuit && <div>CUIT {c.cuit}</div>}
          </>
        )}
      </div>

      <div className="ticket-corte">
        <div className="flex items-baseline justify-between gap-2">
          <span className="uppercase">Comprobante</span>
          <b className="text-[15px]">N.º {String(v.numero).padStart(6, '0')}</b>
        </div>
        <div>{fechaHora(v.fecha)}</div>
        {v.estado === 'anulada' && <div className="mt-1 border-2 border-black text-center text-[15px] font-bold uppercase">Anulado</div>}
      </div>

      <div className="ticket-corte">
        <div>
          Cliente: <b>{v.cliente ?? 'Venta de mostrador'}</b>
        </div>
        {cliente?.direccion && <div>{cliente.direccion}</div>}
        {cliente?.telefono && <div>Tel. {cliente.telefono}</div>}
        <div>
          Pago: <b>{pagoEnComprobante(v)}</b>
        </div>
        {v.vence_el && <div>Vence el {fecha(v.vence_el)}</div>}
        <div>Atendió: {v.usuario ?? '—'}</div>
      </div>

      <div className="ticket-corte">
        {items.map((i) => (
          <div key={i.id} className="break-inside-avoid py-[2px]">
            <div className="font-semibold">
              {i.descripcion}
              {i.unidad && <span className="font-normal"> · {i.unidad}</span>}
            </div>
            <div className="flex justify-between gap-2">
              <span>
                {i.cantidad} x {pesos(i.precio_unitario)}
              </span>
              <span className="whitespace-nowrap">{pesos(i.subtotal ?? i.cantidad * i.precio_unitario)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="ticket-corte break-inside-avoid">
        {Boolean(v.ajuste) && (
          <>
            <div className="flex justify-between gap-2">
              <span>Subtotal</span>
              <span className="whitespace-nowrap">{pesos(v.total - v.ajuste)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>{v.ajuste < 0 ? 'Descuento' : 'Recargo'}</span>
              <span className="whitespace-nowrap">
                {v.ajuste < 0 ? '−' : '+'} {pesos(Math.abs(v.ajuste))}
              </span>
            </div>
          </>
        )}
        <div className="flex items-baseline justify-between gap-2 text-[17px] font-bold">
          <span>TOTAL</span>
          <span className="whitespace-nowrap">{pesos(v.total)}</span>
        </div>
        {pagosDeVenta(v).cuenta_corriente > 0 && cliente && (
          <div className="mt-1 flex justify-between gap-2">
            <span>Saldo de cuenta corriente al emitir</span>
            <b className="whitespace-nowrap">{pesos(cliente.saldo)}</b>
          </div>
        )}
      </div>

      {v.nota && <div className="ticket-corte">Nota: {v.nota}</div>}

      <div className="ticket-corte text-center">
        <div>{c.leyenda_comprobante}</div>
        {c.pie_comprobante && <div className="whitespace-pre-line">{c.pie_comprobante}</div>}
      </div>
    </div>
  )
}
