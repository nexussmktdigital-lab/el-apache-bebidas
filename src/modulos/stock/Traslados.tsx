import { useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Plus, Trash2 } from 'lucide-react'
import { useSucursal } from '@/app/Sucursal'
import { BotonExcel } from '@/componentes/BotonExcel'
import { BuscadorLista } from '@/componentes/BuscadorLista'
import { Modal } from '@/componentes/Modal'
import { useAvisar } from '@/componentes/Toast'
import { Boton, Campo, Entrada, Panel, Selector, Tabla, Vacio } from '@/componentes/ui'
import { nombreArchivo, type HojaExcel } from '@/lib/excel'
import { fechaHora, hoyISO } from '@/lib/formato'
import { mensajeError, useProductos } from '@/modulos/productos/api'
import { etiquetaUnidad, type TrasladoVista } from '@/tipos/supabase'
import { useTrasladarStock, useTraslados } from './api'

/** Mover mercadería de una sucursal a otra. Solo el superusuario (lo controla la base). */
export function Traslados() {
  const { sucursales, id, nombre } = useSucursal()
  const productos = useProductos()
  const traslados = useTraslados()
  const trasladar = useTrasladarStock()
  const avisar = useAvisar()
  const [origen, setOrigen] = useState(id ?? sucursales[0].id)
  const [destino, setDestino] = useState(() => sucursales.find((s) => s.id !== (id ?? sucursales[0].id))?.id ?? '')
  const [renglones, setRenglones] = useState<Array<{ producto_id: string; cantidad: number }>>([])
  const [productoSel, setProductoSel] = useState('')
  const [cantidad, setCantidad] = useState('')
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [detalle, setDetalle] = useState<TrasladoVista | null>(null)

  const porId = useMemo(() => new Map((productos.data ?? []).map((p) => [p.id, p])), [productos.data])
  const hay = (productoId: string, sucursalId: string) => porId.get(productoId)?.stocks[sucursalId]?.actual ?? 0
  const cargado = (productoId: string) => renglones.find((r) => r.producto_id === productoId)?.cantidad ?? 0
  const opciones = (productos.data ?? []).filter((p) => hay(p.id, origen) - cargado(p.id) > 0)
  const seleccionado = porId.get(productoSel)
  const nombreDe = (sucursalId: string) => sucursales.find((s) => s.id === sucursalId)?.nombre ?? ''
  const bultos = renglones.reduce((t, r) => t + r.cantidad, 0)

  function cambiarOrigen(nuevo: string) {
    if (nuevo === destino) setDestino(origen)
    setOrigen(nuevo)
    // Lo agregado se controló contra el stock del origen anterior.
    setRenglones([])
    setProductoSel('')
    setError(null)
  }

  function agregar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const n = Number.parseInt(cantidad, 10)
    if (!seleccionado) return setError('Elegí un producto.')
    if (!Number.isFinite(n) || n <= 0) return setError('Escribí cuántos se trasladan.')
    const total = cargado(seleccionado.id) + n
    if (total > hay(seleccionado.id, origen)) return setError(`En ${nombreDe(origen)} quedan ${hay(seleccionado.id, origen)} de ${seleccionado.nombre}.`)
    setRenglones((rs) => [...rs.filter((r) => r.producto_id !== seleccionado.id), { producto_id: seleccionado.id, cantidad: total }])
    setProductoSel('')
    setCantidad('')
  }

  function confirmar() {
    setError(null)
    trasladar.mutate(
      { origen_id: origen, destino_id: destino, nota: nota.trim(), items: renglones },
      {
        onSuccess: (numero) => {
          avisar(`Traslado N.º ${numero} registrado: ${bultos} a ${nombreDe(destino)}`, 'ok')
          setRenglones([])
          setNota('')
        },
        onError: (e) => setError(mensajeError(e)),
      },
    )
  }

  return (
    <>
      <p className="mb-4 text-tinta-2">Lo que se traslada sale del stock de una sucursal y entra en la otra, con su costo y su vencimiento. No cuenta como venta ni como compra.</p>

      <Panel titulo="Nuevo traslado">
        <div className="mb-3 grid gap-3 md:grid-cols-3">
          <Campo etiqueta="Sale de">
            <Selector value={origen} onChange={(e) => cambiarOrigen(e.target.value)}>
              {sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </Selector>
          </Campo>
          <Campo etiqueta="Va a">
            <Selector value={destino} onChange={(e) => setDestino(e.target.value)}>
              {sucursales.filter((s) => s.id !== origen).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </Selector>
          </Campo>
          <Campo etiqueta="Nota" ayuda="Opcional. Quién lo llevó, por ejemplo.">
            <Entrada value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} />
          </Campo>
        </div>

        <form onSubmit={agregar} className="mb-3 grid gap-2.5 rounded-xl border border-borde bg-fondo/60 p-3 md:grid-cols-[3fr_1fr_auto] md:items-end">
          <Campo etiqueta="Producto">
            <BuscadorLista
              opciones={opciones}
              clave={(p) => p.id}
              texto={(p) => `${p.nombre} ${p.codigo ?? ''} ${p.marca ?? ''} ${p.categoria ?? ''}`}
              etiqueta={(p) => p.nombre}
              render={(p) => (
                <>
                  <div className="font-semibold">{p.nombre}</div>
                  <div className="text-xs text-tinta-3">
                    {etiquetaUnidad(p.unidad_venta, p.unidades_por_bulto)} · {nombreDe(origen)}: {hay(p.id, origen) - cargado(p.id)} · {nombreDe(destino)}: {hay(p.id, destino)}
                  </div>
                </>
              )}
              valor={productoSel}
              onElegir={setProductoSel}
              placeholder="Escribí nombre o código"
            />
          </Campo>
          <Campo etiqueta={seleccionado ? `Cantidad (${etiquetaUnidad(seleccionado.unidad_venta, seleccionado.unidades_por_bulto)})` : 'Cantidad'}>
            <Entrada type="number" min={1} inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          </Campo>
          <Boton type="submit"><Plus size={16} /> Agregar</Boton>
        </form>

        <Tabla>
          <thead>
            <tr>
              <th>Producto</th>
              <th className="text-right!">Se traslada</th>
              <th className="text-right!">Queda en {nombreDe(origen)}</th>
              <th className="text-right!">Queda en {nombreDe(destino)}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {renglones.length === 0 && (
              <tr><td colSpan={5} className="text-mudo">Todavía no agregaste productos a este traslado.</td></tr>
            )}
            {renglones.map((r) => {
              const p = porId.get(r.producto_id)
              return (
                <tr key={r.producto_id}>
                  <td className="font-semibold">{p?.nombre ?? 'Producto'}</td>
                  <td className="text-right whitespace-nowrap">{r.cantidad} {p ? etiquetaUnidad(p.unidad_venta, p.unidades_por_bulto) : ''}</td>
                  <td className="text-right">{hay(r.producto_id, origen) - r.cantidad}</td>
                  <td className="text-right">{hay(r.producto_id, destino) + r.cantidad}</td>
                  <td className="text-right">
                    <Boton chico variante="fantasma" onClick={() => setRenglones((rs) => rs.filter((x) => x.producto_id !== r.producto_id))} aria-label={`Quitar ${p?.nombre ?? ''}`}>
                      <Trash2 size={14} />
                    </Boton>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Tabla>

        <div className="mt-3 flex justify-end">
          <Boton variante="primario" onClick={confirmar} cargando={trasladar.isPending} disabled={renglones.length === 0 || !destino}>
            Trasladar a {nombreDe(destino)}
          </Boton>
        </div>
        {error && <div className="mt-2 rounded-lg bg-mal-tinte px-3 py-2 text-[13px] text-mal" role="alert">{error}</div>}
      </Panel>

      <Panel
        titulo="Historial de traslados"
        extra={traslados.data && traslados.data.length > 0 && <BotonExcel archivo={nombreArchivo('traslados', hoyISO())} hojas={() => [hojaTraslados(traslados.data!, nombre)]} />}
      >
        {traslados.isLoading && <Vacio>Cargando…</Vacio>}
        {traslados.error && <Vacio>No pudimos cargar los traslados.</Vacio>}
        {traslados.data?.length === 0 && <Vacio>Todavía no hay traslados.</Vacio>}
        {traslados.data && traslados.data.length > 0 && (
          <Tabla>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Recorrido</th>
                <th>Detalle</th>
                <th className="text-right!">Cantidad</th>
                <th>Cargó</th>
              </tr>
            </thead>
            <tbody>
              {traslados.data.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap">
                    <button type="button" className="text-left font-semibold text-azul hover:underline" onClick={() => setDetalle(t)}>N.º {t.numero}</button>
                    <small className="block text-mudo">{fechaHora(t.fecha)}</small>
                  </td>
                  <td className="whitespace-nowrap">{t.origen} <ArrowRight size={13} className="inline" aria-label="a" /> {t.destino}</td>
                  <td className="max-w-[320px] truncate text-tinta-2">{t.items.map((i) => `${i.cantidad} x ${i.producto}`).join(', ')}</td>
                  <td className="text-right font-semibold">{t.bultos}</td>
                  <td className="whitespace-nowrap text-tinta-2">{t.usuario ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
        )}
      </Panel>

      {detalle && (
        <Modal titulo={`Traslado N.º ${detalle.numero} · ${detalle.origen} a ${detalle.destino}`} onCerrar={() => setDetalle(null)}>
          <div className="mb-3 text-sm text-tinta-2">
            Cargó {detalle.usuario ?? '—'} el {fechaHora(detalle.fecha)}
            {detalle.nota && <div>Nota: {detalle.nota}</div>}
          </div>
          <Tabla>
            <thead><tr><th>Producto</th><th className="text-right!">Cantidad</th></tr></thead>
            <tbody>
              {detalle.items.map((i) => (
                <tr key={i.producto}>
                  <td className="font-semibold">{i.producto}</td>
                  <td className="text-right whitespace-nowrap">{i.cantidad} {etiquetaUnidad(i.unidad_venta, i.unidades_por_bulto)}</td>
                </tr>
              ))}
            </tbody>
          </Tabla>
          <p className="mt-3 text-[13px] text-tinta-3">Un traslado no se borra. Si hubo un error, cargá otro en sentido contrario.</p>
        </Modal>
      )}
    </>
  )
}

type Renglon = TrasladoVista & { item: TrasladoVista['items'][number] }

function hojaTraslados(filas: TrasladoVista[], sucursal: string): HojaExcel<Renglon> {
  return {
    nombre: 'Traslados',
    titulo: [`El Apache Bebidas · Traslados · ${sucursal}`, 'Últimos 100 traslados, un renglón por producto.'],
    filas: filas.flatMap((t) => t.items.map((item) => ({ ...t, item }))),
    columnas: [
      { titulo: 'N.º', valor: (t) => t.numero, tipo: 'numero', ancho: 8 },
      { titulo: 'Fecha', valor: (t) => fechaHora(t.fecha), ancho: 18 },
      { titulo: 'Sale de', valor: (t) => t.origen, ancho: 14 },
      { titulo: 'Va a', valor: (t) => t.destino, ancho: 14 },
      { titulo: 'Producto', valor: (t) => t.item.producto, ancho: 34 },
      { titulo: 'Unidad', valor: (t) => etiquetaUnidad(t.item.unidad_venta, t.item.unidades_por_bulto), ancho: 14 },
      { titulo: 'Cantidad', valor: (t) => t.item.cantidad, tipo: 'numero', ancho: 10 },
      { titulo: 'Cargó', valor: (t) => t.usuario ?? '', ancho: 18 },
      { titulo: 'Nota', valor: (t) => t.nota, ancho: 30 },
    ],
  }
}
