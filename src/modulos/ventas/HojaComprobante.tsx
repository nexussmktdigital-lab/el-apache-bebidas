import { fechaHora, fecha, pesos } from '@/lib/formato'
import type { Configuracion, ClienteVista, Sucursal, VentaVista } from '@/tipos/supabase'
import { pagoEnComprobante, pagosDeVenta } from './pago'
import logo from '@/recursos/logo.webp'
import logoBaguel from '@/recursos/baguel.png'
import { esSoloFideosBaguel, nombreComprobante, type VentaItemConMarca } from './marcaComprobante'

export type DatosComprobante = { venta: VentaVista; items: VentaItemConMarca[]; conf: Configuracion; cliente: ClienteVista | null; sucursal: Sucursal }

/**
 * Hoja A4 que se imprime: media hoja para el cliente y media para el negocio.
 * Si la venta es tan larga que no entra en media hoja, cada copia sale en su
 * propia hoja (lo resuelve .copia-comprobante en index.css).
 */
export function HojaComprobante(datos: DatosComprobante) {
  return (
    <>
      <div className="copia-comprobante">
        <ContenidoComprobante {...datos} copia="Copia cliente" />
      </div>
      <div className="copia-comprobante">
        <ContenidoComprobante {...datos} copia={`Copia ${nombreComprobante(datos.items, datos.conf)}`} />
      </div>
    </>
  )
}

export function ContenidoComprobante({ venta: v, items, conf: c, cliente, sucursal, copia }: DatosComprobante & { copia?: string }) {
  // `copia` solo viene al imprimir: va más chico para que entren dos comprobantes por hoja.
  const imp = Boolean(copia)
  const fila = imp ? 'py-[2px]' : 'py-1.5'
  // Solo fideos Baguel: cambian el logo y el nombre. Su logo es apaisado y no dice "fideos", por eso el nombre va siempre.
  const baguel = esSoloFideosBaguel(items)
  const nombre = nombreComprobante(items, c)
  const anchoLogo = baguel ? (imp ? 'w-[118px]' : 'w-[150px]') : imp ? 'w-[84px]' : c.comprobante_mostrar_datos ? 'w-[88px]' : 'w-[120px]'
  const chico = imp ? 'text-[10.5px]' : 'text-xs'
  return (
    <div className={imp ? 'bg-white text-[12px] leading-[1.35] text-black' : 'mx-auto max-w-[640px] bg-white text-[13px] text-black'}>
      <div className={`flex items-start justify-between gap-4 border-b border-black/20 ${imp ? 'pb-1.5' : 'pb-3'}`}>
        <div className="flex items-center gap-3">
          <img src={baguel ? logoBaguel : logo} alt={nombre} className={anchoLogo} />
          {baguel && !c.comprobante_mostrar_datos && <div className={`font-titulo font-bold leading-tight ${imp ? 'text-base' : 'text-lg'}`}>{nombre}</div>}
          {c.comprobante_mostrar_datos && (
            <div>
              <div className="font-titulo text-lg font-bold leading-tight">{nombre}</div>
              <div className="text-xs">Sucursal {sucursal.nombre}</div>
              {sucursal.direccion && <div className="text-xs">{sucursal.direccion}</div>}
              {sucursal.telefono && <div className="text-xs">Tel. {sucursal.telefono}</div>}
              {c.cuit && <div className="text-xs">CUIT {c.cuit}</div>}
            </div>
          )}
        </div>
        <div className="text-right">
          <div className={`${chico} uppercase tracking-wide`}>
            Comprobante
            {copia && <span className="ml-2 rounded border border-black/50 px-1.5 py-px font-semibold">{copia}</span>}
          </div>
          <div className={`font-titulo font-bold ${imp ? 'text-base leading-tight' : 'text-xl'}`}>N.º {String(v.numero).padStart(6, '0')}</div>
          <div className="text-xs">{fechaHora(v.fecha)}</div>
          {v.estado === 'anulada' && <div className="mt-1 inline-block rounded border border-black px-2 py-0.5 text-xs font-bold uppercase">Anulado</div>}
        </div>
      </div>

      <div className={`grid grid-cols-2 gap-2 ${chico} ${imp ? 'py-1.5' : 'py-3'}`}>
        <div>
          <div className="uppercase tracking-wide text-black/60">Cliente</div>
          <div className="font-semibold">{v.cliente ?? 'Venta de mostrador'}</div>
          {cliente?.direccion && <div>{cliente.direccion}</div>}
          {cliente?.telefono && <div>Tel. {cliente.telefono}</div>}
        </div>
        <div className="text-right">
          <div className="uppercase tracking-wide text-black/60">Forma de pago</div>
          <div className="font-semibold">{pagoEnComprobante(v)}</div>
          {v.vence_el && <div>Vence el {fecha(v.vence_el)}</div>}
          <div className="mt-1 text-black/60">Atendió: {v.usuario ?? '—'}</div>
        </div>
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr className={`border-y border-black/20 text-left uppercase tracking-wide ${chico}`}>
            <th className={fila}>Producto</th>
            <th className={`${fila} pl-2 text-right whitespace-nowrap`}>Cant.</th>
            <th className={`${fila} pl-2 text-right whitespace-nowrap`}>Precio</th>
            <th className={`${fila} pl-2 text-right whitespace-nowrap`}>Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} className="break-inside-avoid border-b border-black/10">
              <td className={fila}>
                {i.descripcion}
                {i.unidad && <span className="text-black/60"> · {i.unidad}</span>}
              </td>
              <td className={`${fila} pl-2 text-right whitespace-nowrap`}>{i.cantidad}</td>
              <td className={`${fila} pl-2 text-right whitespace-nowrap`}>{pesos(i.precio_unitario)}</td>
              <td className={`${fila} pl-2 text-right whitespace-nowrap`}>{pesos(i.subtotal ?? i.cantidad * i.precio_unitario)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="table-row-group">
          {Boolean(v.ajuste) && (
            <>
              <tr className="break-inside-avoid">
                <td colSpan={3} className={`${imp ? 'pt-1' : 'pt-2'} text-right`}>Subtotal</td>
                <td className={`${imp ? 'pt-1' : 'pt-2'} pl-2 text-right whitespace-nowrap`}>{pesos(v.total - v.ajuste)}</td>
              </tr>
              <tr className="break-inside-avoid">
                <td colSpan={3} className="text-right">{v.ajuste < 0 ? 'Descuento' : 'Recargo'}</td>
                <td className="pl-2 text-right whitespace-nowrap">{v.ajuste < 0 ? '−' : '+'} {pesos(Math.abs(v.ajuste))}</td>
              </tr>
            </>
          )}
          <tr className="break-inside-avoid">
            <td colSpan={3} className={`${imp ? 'pt-1' : 'pt-2'} text-right font-semibold`}>Total</td>
            <td className={`${imp ? 'pt-1 text-base' : 'pt-2 text-lg'} pl-2 text-right font-titulo font-bold whitespace-nowrap`}>{pesos(v.total)}</td>
          </tr>
        </tfoot>
      </table>

      {pagosDeVenta(v).cuenta_corriente > 0 && cliente && (
        <div className={`rounded border border-black/20 ${chico} ${imp ? 'mt-1.5 px-2 py-1' : 'mt-3 p-2'}`}>
          <div className="flex justify-between">
            <span>Saldo de cuenta corriente al emitir</span>
            <b>{pesos(cliente.saldo)}</b>
          </div>
        </div>
      )}

      {v.nota && <div className={`${chico} ${imp ? 'mt-1.5' : 'mt-3'}`}>Nota: {v.nota}</div>}

      <div className={`border-t border-black/20 text-center text-black/70 ${imp ? 'mt-2 pt-1 text-[10px]' : 'mt-4 pt-2 text-[11px]'}`}>
        <div>{c.leyenda_comprobante}</div>
        {c.pie_comprobante && <div className={`whitespace-pre-line ${imp ? '' : 'mt-1'}`}>{c.pie_comprobante}</div>}
      </div>
    </div>
  )
}
