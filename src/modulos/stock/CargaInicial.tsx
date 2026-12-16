import { useMemo, useState } from 'react'
import { PedirSucursal, useSucursal } from '@/app/Sucursal'
import { useAvisar } from '@/componentes/Toast'
import { Aviso, Boton, Entrada, Panel, Tabla, Vacio } from '@/componentes/ui'
import { coincide } from '@/lib/buscar'
import { hoyISO } from '@/lib/formato'
import { mensajeError, useProductos } from '@/modulos/productos/api'
import { etiquetaUnidad } from '@/tipos/supabase'
import { useCargarStockSucursal } from './api'

/** Stock de arranque de una sucursal: los productos que todavía no tuvieron stock ahí. */
export function CargaInicial() {
  const { id, nombre } = useSucursal()
  const productos = useProductos()
  const cargar = useCargarStockSucursal()
  const avisar = useAvisar()
  const [busqueda, setBusqueda] = useState('')
  const [datos, setDatos] = useState<Record<string, { cantidad: string; vence: string }>>({})
  const [error, setError] = useState<string | null>(null)

  const pendientes = useMemo(() => (productos.data ?? []).filter((p) => p.activo && id && !p.stocks[id]?.iniciado), [productos.data, id])
  const visibles = pendientes.filter((p) => coincide(`${p.nombre} ${p.codigo ?? ''} ${p.marca ?? ''} ${p.categoria ?? ''}`, busqueda))
  const items = pendientes.flatMap((p) => {
    const cantidad = Number.parseInt(datos[p.id]?.cantidad ?? '', 10)
    return cantidad > 0 ? [{ producto_id: p.id, cantidad, fecha_vencimiento: datos[p.id].vence || null }] : []
  })

  if (!id) return <PedirSucursal titulo="Carga inicial de stock" para="cargar el stock de arranque" />

  const cambiar = (productoId: string, campo: 'cantidad' | 'vence', valor: string) =>
    setDatos((d) => ({ ...d, [productoId]: { ...(d[productoId] ?? { cantidad: '', vence: '' }), [campo]: valor } }))

  function guardar() {
    setError(null)
    cargar.mutate(
      { sucursal_id: id!, items },
      {
        onSuccess: (n) => {
          avisar(`Stock cargado en ${nombre}: ${n} ${n === 1 ? 'producto' : 'productos'}`, 'ok')
          setDatos({})
        },
        onError: (e) => setError(mensajeError(e)),
      },
    )
  }

  return (
    <>
      <p className="mb-4 text-tinta-2">Anotá lo que hay hoy en {nombre}. Cada producto se carga una sola vez: después, el stock se mueve con ventas, compras, traslados y ajustes.</p>
      <Aviso>
        Podés guardar de a partes: lo que dejes vacío queda en la lista para más adelante. Si la mercadería sale de otra sucursal, no la cargues acá: usá <b>Traslados</b>.
      </Aviso>

      <Panel titulo={`Stock de arranque · ${nombre}`}>
        {productos.isLoading && <Vacio>Cargando…</Vacio>}
        {productos.error && <Vacio>No pudimos cargar los productos.</Vacio>}
        {productos.data && pendientes.length === 0 && <Vacio>Todos los productos activos ya tienen stock cargado en {nombre}.</Vacio>}
        {pendientes.length > 0 && (
          <>
            <Entrada className="mb-2 w-full md:max-w-[360px]" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar producto" aria-label="Buscar producto" />
            <Tabla>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Cantidad</th>
                  <th>Vence (opcional)</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <b>{p.nombre}</b>
                      <small className="block text-mudo">{etiquetaUnidad(p.unidad_venta, p.unidades_por_bulto)}</small>
                    </td>
                    <td>
                      <Entrada className="w-[84px]" type="number" min={1} inputMode="numeric" value={datos[p.id]?.cantidad ?? ''} onChange={(e) => cambiar(p.id, 'cantidad', e.target.value)} aria-label={`Cantidad de ${p.nombre}`} />
                    </td>
                    <td>
                      <Entrada className="w-[140px]" type="date" min={hoyISO()} value={datos[p.id]?.vence ?? ''} onChange={(e) => cambiar(p.id, 'vence', e.target.value)} aria-label={`Vencimiento de ${p.nombre}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
            {visibles.length === 0 && <Vacio>Ningún producto pendiente coincide con la búsqueda.</Vacio>}
            <div className="mt-3 flex items-center justify-end gap-3 border-t border-borde pt-3">
              <span className="text-sm text-tinta-2">{items.length} de {pendientes.length} con cantidad</span>
              <Boton variante="primario" onClick={guardar} cargando={cargar.isPending} disabled={items.length === 0}>Cargar stock</Boton>
            </div>
          </>
        )}
        {error && <div className="mt-2 rounded-lg bg-mal-tinte px-3 py-2 text-[13px] text-mal" role="alert">{error}</div>}
      </Panel>
    </>
  )
}
