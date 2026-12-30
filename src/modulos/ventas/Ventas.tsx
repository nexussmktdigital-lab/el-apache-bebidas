import { Fragment, useMemo, useState, type FormEvent } from 'react'
import { ChevronDown, ChevronRight, Minus, Plus, Printer, RotateCcw, Search, Trash2, XCircle } from 'lucide-react'
import { usePerfil } from '@/app/AuthProvider'
import { PedirSucursal, useSucursal } from '@/app/Sucursal'
import { OtrasSucursales } from '@/modulos/stock/OtrasSucursales'
import { puede } from '@/lib/permisos'
import { aPesos, fecha, fechaHora, hoyISO, pesos } from '@/lib/formato'
import { etiquetaUnidad, FORMAS_COBRO, NOMBRE_FORMA_PAGO, type ClienteVista, type FormaPago, type ProductoVista, type VentaVista } from '@/tipos/supabase'
import { Aviso, Boton, Campo, Entrada, Insignia, Panel, Tabla, Vacio } from '@/componentes/ui'
import { Modal } from '@/componentes/Modal'
import { BuscadorLista } from '@/componentes/BuscadorLista'
import { coincide, normalizar } from '@/lib/buscar'
import { useAvisar } from '@/componentes/Toast'
import { useProductos, mensajeError } from '@/modulos/productos/api'
import { useClientes } from '@/modulos/clientes/api'
import { FormularioCliente } from '@/modulos/clientes/Clientes'
import { diaCorto, diaLargo, resumenPorDia } from './dias'
import { CorregirFormaPago } from './CorregirFormaPago'
import { CargarPagoVenta } from './CargarPagoVenta'
import { PagosADefinir } from './PagosADefinir'
import { SelectorFormaPago } from './SelectorFormaPago'
import { Vuelto } from './Vuelto'
import { PagoCombinado } from './PagoCombinado'
import { COMBINADO_VACIO, leerCombinado, pagoEnComprobante, pagosDeVenta, textoPagos, totalesPorMedio, type TextosCombinado } from './pago'
import { useAnularVenta, useConfirmarVenta, useVentaItems, useVentas } from './api'
import { Comprobante } from './Comprobante'
import { AvisoCajaCerrada } from '@/modulos/caja/AvisoCajaCerrada'
import { BotonExcel } from '@/componentes/BotonExcel'
import { nombreArchivo, type HojaExcel } from '@/lib/excel'

interface Renglon {
  producto: ProductoVista
  cantidad: number
  /** Precio puesto a mano para esta venta (solo el superusuario). Sin valor: el que corresponde. */
  precio?: number
}

/**
 * Al vender se puede combinar más de un medio, o dejar el pago para después:
 * el reparto sale sin saber cómo paga el cliente.
 */
const FORMAS_AL_VENDER: readonly FormaPago[] = [...FORMAS_COBRO, 'combinado', 'a_definir']

function restarDias(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10)
}

export function Ventas() {
  const perfil = usePerfil()
  const sucursal = useSucursal()
  const veCostos = puede(perfil.rol, 'ver_ganancias')
  const anula = puede(perfil.rol, 'anular_ventas')
  const anulaAntiguas = puede(perfil.rol, 'anular_ventas_antiguas')
  const corrige = puede(perfil.rol, 'corregir_pago')
  const manejaCaja = puede(perfil.rol, 'manejar_caja')
  const avisar = useAvisar()

  const productos = useProductos()
  const clientes = useClientes()
  const confirmar = useConfirmarVenta()

  const [busqueda, setBusqueda] = useState('')
  const [carrito, setCarrito] = useState<Renglon[]>([])
  const [clienteId, setClienteId] = useState('')
  const [forma, setForma] = useState<FormaPago | null>(null)
  const [nota, setNota] = useState('')
  // Con cuánto paga en efectivo, para calcular el vuelto. Solo ayuda en pantalla: no viaja con la venta.
  const [pagaCon, setPagaCon] = useState('')
  // Importes de un pago combinado: cuánto va con cada medio.
  const [combinado, setCombinado] = useState<TextosCombinado>(COMBINADO_VACIO)
  const [error, setError] = useState<string | null>(null)
  const [comprobante, setComprobante] = useState<string | null>(null)
  const [rango, setRango] = useState<'hoy' | '7' | '30' | 'dia'>('hoy')
  // Un día suelto elegido en el calendario, o un día marcado dentro de los 7 o 30 que se están viendo.
  const [diaSuelto, setDiaSuelto] = useState('')
  const [diaMarcado, setDiaMarcado] = useState<string | null>(null)
  const [anulando, setAnulando] = useState<VentaVista | null>(null)
  const [corrigiendo, setCorrigiendo] = useState<VentaVista | null>(null)
  const [cargandoPago, setCargandoPago] = useState<VentaVista | null>(null)
  const [avisoContado, setAvisoContado] = useState(false)
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set())
  const [nuevoCliente, setNuevoCliente] = useState(false)
  const creaClientes = puede(perfil.rol, 'editar_clientes')
  // Solo el superusuario: el servidor rechaza un precio o un total a mano de cualquier otro.
  const cambiaPrecios = puede(perfil.rol, 'cambiar_precio_venta')
  // Total a mano. Vale mientras la suma de los productos sea la misma sobre la que se escribió.
  const [totalMano, setTotalMano] = useState<{ valor: number; sobre: number } | null>(null)

  const hoy = hoyISO()
  const desde = rango === 'dia' ? diaSuelto : rango === 'hoy' ? hoy : restarDias(hoy, rango === '7' ? 6 : 29)
  const hasta = rango === 'dia' ? diaSuelto : hoy
  const ventas = useVentas(desde, hasta)

  const disponibles = useMemo(() => {
    return (productos.data ?? [])
      .filter((p) => p.activo)
      .filter((p) => coincide(`${p.nombre} ${p.codigo ?? ''} ${p.marca ?? ''} ${p.categoria ?? ''}`, busqueda))
      .slice(0, 12)
  }, [productos.data, busqueda])

  // Sucursal sin nada de stock: no se puede agregar ningún producto y hay que decir por qué.
  // Le pasa a quien elige sucursal y quedó parado en una que todavía no tiene mercadería.
  const activos = useMemo(() => (productos.data ?? []).filter((p) => p.activo), [productos.data])
  const sinStockAca = sucursal.id !== null && activos.length > 0 && activos.every((p) => p.stock_actual <= 0)
  const conStock = sucursal.sucursales.filter((s) => s.id !== sucursal.id && activos.some((p) => (p.stocks[s.id]?.actual ?? 0) > 0))

  const enCarrito = (id: string) => carrito.find((r) => r.producto.id === id)?.cantidad ?? 0
  const clienteSel = clientes.data?.find((c) => c.id === clienteId) ?? null
  // Cliente con precio especial: se usa el precio especial del producto, si lo tiene.
  // Es solo para mostrar: el precio que se cobra lo decide el servidor al confirmar.
  const conEspecial = Boolean(clienteSel?.precio_especial)
  const esEspecial = (p: ProductoVista) => conEspecial && p.precio_especial != null
  const precioDe = (p: ProductoVista) => (esEspecial(p) ? p.precio_especial! : p.precio_venta)
  const cobraDe = (r: Renglon) => r.precio ?? precioDe(r.producto)
  const suma = carrito.reduce((s, r) => s + r.cantidad * cobraDe(r), 0)
  const totalPuesto = totalMano && totalMano.sobre === suma ? totalMano.valor : null
  const total = totalPuesto ?? suma
  const ajuste = total - suma
  const reparto = leerCombinado(combinado, total)
  // Lo que esta venta le suma a la deuda del cliente, y lo que se cobra en efectivo.
  const parteCuenta = forma === 'cuenta_corriente' ? total : forma === 'combinado' ? reparto.pagos.cuenta_corriente : 0
  const parteEfectivo = forma === 'efectivo' ? total : forma === 'combinado' ? reparto.pagos.efectivo : 0
  const costoTotal = carrito.reduce((s, r) => s + r.cantidad * (r.producto.costo_actual ?? 0), 0)
  const clientesActivos = useMemo(() => (clientes.data ?? []).filter((c) => c.activo), [clientes.data])

  function agregar(p: ProductoVista, cantidad = 1) {
    setError(null)
    const ya = enCarrito(p.id)
    if (ya + cantidad > p.stock_actual) {
      avisar(`No alcanza el stock de ${p.nombre}: quedan ${p.stock_actual}`, 'mal')
      return
    }
    setCarrito((c) => (ya ? c.map((r) => (r.producto.id === p.id ? { ...r, cantidad: r.cantidad + cantidad } : r)) : [...c, { producto: p, cantidad }]))
    setBusqueda('')
  }

  function cambiar(id: string, delta: number) {
    setCarrito((c) =>
      c
        .map((r) => {
          if (r.producto.id !== id) return r
          const n = r.cantidad + delta
          if (n > r.producto.stock_actual) {
            avisar(`No alcanza el stock: quedan ${r.producto.stock_actual}`, 'mal')
            return r
          }
          return { ...r, cantidad: n }
        })
        .filter((r) => r.cantidad > 0),
    )
  }

  function fijarCantidad(id: string, valor: string) {
    const n = Number.parseInt(valor, 10)
    if (!Number.isFinite(n)) return
    setCarrito((c) => c.map((r) => (r.producto.id === id ? { ...r, cantidad: Math.max(1, Math.min(n, r.producto.stock_actual)) } : r)))
  }

  function fijarPrecio(id: string, n: number | null) {
    setError(null)
    setCarrito((c) => c.map((r) => (r.producto.id === id ? { ...r, precio: n == null || n === precioDe(r.producto) ? undefined : n } : r)))
  }

  function agregarPorBusqueda() {
    if (disponibles.length === 1) agregar(disponibles[0])
    else if (disponibles.length > 1) {
      // Si escribió un código exacto, lo agrega directo.
      const exacto = disponibles.find((p) => p.codigo && normalizar(p.codigo) === normalizar(busqueda))
      if (exacto) agregar(exacto)
    }
  }

  function buscarEnter(e: FormEvent) {
    e.preventDefault()
    agregarPorBusqueda()
  }

  // La forma de pago no viene elegida, salvo que el cliente sea de cuenta corriente.
  function elegirCliente(id: string, esDeCuenta = clientes.data?.find((c) => c.id === id)?.cuenta_corriente ?? false) {
    setError(null)
    setClienteId(id)
    setForma((f) => (esDeCuenta ? 'cuenta_corriente' : f === 'cuenta_corriente' ? null : f))
  }

  function confirmarVenta() {
    setError(null)
    if (carrito.length === 0) return setError('Agregá al menos un producto.')
    if (!forma) return setError('Elegí la forma de pago: efectivo, transferencia, cuenta corriente, combinado o a definir.')
    if (forma === 'combinado' && reparto.error) return setError(reparto.error)
    if (forma === 'combinado' && parteCuenta > 0 && !clienteId) return setError('Para dejar una parte en cuenta corriente elegí un cliente.')
    if (forma === 'cuenta_corriente' && !clienteId) return setError('Para cuenta corriente elegí un cliente.')
    if (forma === 'cuenta_corriente' && total === 0) return setError('Una venta en cuenta corriente no puede quedar en $ 0.')
    // En un combinado ya se eligió a propósito cuánto va a la cuenta: no hace falta preguntar.
    if ((forma === 'efectivo' || forma === 'transferencia') && clienteSel?.cuenta_corriente) return setAvisoContado(true)
    registrar(forma)
  }

  function registrar(formaPago: FormaPago) {
    setAvisoContado(false)
    confirmar.mutate(
      { sucursal_id: sucursal.id, cliente_id: clienteId || null, forma_pago: formaPago, ...(formaPago === 'combinado' ? { pagos: reparto.pagos } : {}), nota: nota.trim(), items: carrito.map((r) => ({ producto_id: r.producto.id, cantidad: r.cantidad, ...(r.precio != null ? { precio: r.precio } : {}) })), ...(totalPuesto != null ? { total: totalPuesto } : {}) },
      {
        onSuccess: (id) => {
          const bajos = carrito.filter((r) => r.producto.stock_minimo > 0 && r.producto.stock_actual - r.cantidad <= r.producto.stock_minimo).map((r) => r.producto.nombre)
          const hecha = `Venta confirmada por ${pesos(total)}${formaPago === 'a_definir' ? ', con el pago a definir' : formaPago === 'combinado' ? `: ${textoPagos(reparto.pagos)}` : ''}`
          avisar(bajos.length ? `${hecha}. Stock mínimo: ${bajos.join(', ')}` : hecha, 'ok')
          setCarrito([])
          setTotalMano(null)
          setClienteId('')
          setForma(null)
          setNota('')
          setPagaCon('')
          setCombinado(COMBINADO_VACIO)
          setComprobante(id)
        },
        onError: (e) => setError(mensajeError(e)),
      },
    )
  }

  const delRango = ventas.data ?? []
  const variosDias = rango === '7' || rango === '30'
  const porDia = variosDias ? resumenPorDia(delRango) : []
  // El día que se está mirando, si es uno solo que no es hoy.
  const diaVisto = rango === 'dia' ? diaSuelto : variosDias ? diaMarcado : null
  const lista = variosDias && diaMarcado ? delRango.filter((v) => v.dia === diaMarcado) : delRango
  const desdeLista = diaVisto ?? desde
  const hastaLista = diaVisto ?? hasta

  function elegirRango(r: 'hoy' | '7' | '30') {
    setRango(r)
    setDiaMarcado(null)
  }

  function elegirDia(d: string) {
    setDiaMarcado(null)
    if (!d || d >= hoy) return setRango('hoy')
    setDiaSuelto(d)
    setRango('dia')
  }
  const totalRango = lista.filter((v) => v.estado === 'confirmada').reduce((s, v) => s + v.total, 0)
  const confirmadas = lista.filter((v) => v.estado === 'confirmada')
  // Lo que entró por cada medio: una venta combinada suma su parte en cada uno.
  const porMedio = totalesPorMedio(confirmadas)
  const porForma = ([...FORMAS_COBRO, 'a_definir'] as const).map((f) => ({ forma: f, total: porMedio[f] })).filter((x) => x.total > 0)
  const todas = sucursal.id === null
  const columnas = (veCostos ? 8 : 7) + (todas ? 1 : 0)

  function alternar(id: string) {
    setAbiertas((a) => {
      const n = new Set(a)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  const gananciaRango = veCostos ? lista.filter((v) => v.estado === 'confirmada').reduce((s, v) => s + (v.ganancia ?? 0), 0) : null

  // Período de la lista y Excel. Van al lado del título; en el celular, debajo.
  const controlesLista = (
    <>
      {(['hoy', '7', '30'] as const).map((r) => (
        <Boton key={r} chico variante={rango === r ? 'primario' : 'secundario'} onClick={() => elegirRango(r)}>
          {r === 'hoy' ? 'Hoy' : `${r} días`}
        </Boton>
      ))}
      <input
        type="date"
        aria-label="Ver las ventas de un día"
        title="Ver las ventas de un día"
        max={hoy}
        value={rango === 'dia' ? diaSuelto : ''}
        onChange={(e) => elegirDia(e.target.value)}
        className={`rounded-lg border bg-white px-2 py-[3px] text-[12.5px] outline-none focus:border-azul focus:ring-2 focus:ring-azul-tinte ${rango === 'dia' ? 'border-azul text-tinta' : 'border-borde text-tinta-2'}`}
      />
      <BotonExcel archivo={nombreArchivo('ventas', desdeLista === hastaLista ? desdeLista : `${desdeLista}-al-${hastaLista}`)} disabled={lista.length === 0} hojas={() => [hojaVentas(lista, desdeLista, hastaLista, veCostos, sucursal.nombre)]} />
    </>
  )

  return (
    <>
      <p className="mb-4 text-tinta-2">Armá la venta con todos los productos que haga falta. Puede ir a nombre de un cliente o sin cliente. Al confirmar, el stock baja solo.</p>
      <AvisoCajaCerrada />

      {todas ? <PedirSucursal titulo="Nueva venta" para="vender" /> : (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
        <Panel titulo={sucursal.elige ? `Nueva venta · ${sucursal.nombre}` : 'Nueva venta'}>
          {sinStockAca && (
            <div className="mb-3" role="alert">
              <Aviso tono="aviso">
                <b>{sucursal.nombre} no tiene stock cargado</b>, por eso no se puede agregar ningún producto a la venta.{' '}
                {sucursal.elige && conStock.length > 0 ? (
                  <>
                    Si querías vender en otra sucursal, cambiala acá:
                    <span className="mt-2 flex flex-wrap gap-2">
                      {conStock.map((s) => (
                        <Boton key={s.id} type="button" variante="primario" onClick={() => { setCarrito([]); sucursal.elegir(s.id) }}>
                          Vender en {s.nombre}
                        </Boton>
                      ))}
                    </span>
                  </>
                ) : (
                  'Se va a poder vender cuando Lorenzo cargue la mercadería, con una compra o un traslado.'
                )}
              </Aviso>
            </div>
          )}
          <form onSubmit={buscarEnter} className="relative">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-mudo" />
            <Entrada
              className="w-full pl-8 py-2.5"
              placeholder="Buscar producto por nombre o código y Enter para agregar"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  agregarPorBusqueda()
                }
              }}
              inputMode="search"
              autoFocus
            />
          </form>
          {busqueda && (
            <div className="mt-2 max-h-[260px] overflow-y-auto rounded-xl border border-borde">
              {disponibles.length === 0 && <Vacio>No hay productos con esa búsqueda.</Vacio>}
              {disponibles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => agregar(p)}
                  disabled={p.stock_actual <= enCarrito(p.id)}
                  className="flex w-full items-center justify-between gap-3 border-b border-[#F0F0F3] px-3 py-2 text-left last:border-b-0 hover:bg-fondo disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{p.nombre}</div>
                    <div className="text-xs text-tinta-3">
                      {etiquetaUnidad(p.unidad_venta, p.unidades_por_bulto)} ·{' '}
                      {p.stock_actual <= 0 ? <b className="font-semibold text-mal">sin stock en {sucursal.nombre}</b> : <>quedan {p.stock_actual - enCarrito(p.id)}</>}
                      <OtrasSucursales p={p} />
                    </div>
                  </div>
                  <PrecioRenglon p={p} especial={esEspecial(p)} />
                </button>
              ))}
            </div>
          )}

          <div className="mt-3">
            <Tabla>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th className="text-right!">Cantidad</th>
                  <th className="text-right!">Precio</th>
                  <th className="text-right!">Subtotal</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {carrito.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-mudo">Todavía no agregaste productos a esta venta.</td>
                  </tr>
                )}
                {carrito.map((r) => (
                  <tr key={r.producto.id}>
                    <td>
                      <b>{r.producto.nombre}</b>
                      <small className="block text-mudo">{etiquetaUnidad(r.producto.unidad_venta, r.producto.unidades_por_bulto)}</small>
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <Boton chico onClick={() => cambiar(r.producto.id, -1)} aria-label="Menos"><Minus size={14} /></Boton>{' '}
                      <input
                        type="number"
                        min={1}
                        max={r.producto.stock_actual}
                        value={r.cantidad}
                        onChange={(e) => fijarCantidad(r.producto.id, e.target.value)}
                        className="w-[56px] rounded-md border border-borde px-1.5 py-1 text-center text-sm"
                        aria-label="Cantidad"
                      />{' '}
                      <Boton chico onClick={() => cambiar(r.producto.id, 1)} aria-label="Más"><Plus size={14} /></Boton>
                    </td>
                    <td className="text-right">
                      {cambiaPrecios ? (
                        <span className="inline-flex flex-col items-end gap-0.5 leading-tight">
                          <ImporteEditable valor={cobraDe(r)} onCambiar={(n) => fijarPrecio(r.producto.id, n)} etiqueta={`Precio de ${r.producto.nombre}`} />
                          {/* Notas cortas, una por línea: la columna no se ensancha en pantallas angostas. */}
                          {r.precio != null ? (
                            <>
                              <small className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-aviso">
                                a mano
                                <button type="button" className="text-azul hover:text-tinta" onClick={() => fijarPrecio(r.producto.id, null)} title={`Volver a ${pesos(precioDe(r.producto))}`} aria-label={`Volver al precio de ${r.producto.nombre}`}>
                                  <RotateCcw size={12} />
                                </button>
                              </small>
                              <small className="whitespace-nowrap text-tinta-3"><s>{pesos(precioDe(r.producto))}</s></small>
                            </>
                          ) : esEspecial(r.producto) && (
                            <small className="whitespace-nowrap text-tinta-3">precio especial · <s>{pesos(r.producto.precio_venta)}</s></small>
                          )}
                          {r.producto.costo_actual != null && cobraDe(r) < r.producto.costo_actual && (
                            <small className="whitespace-nowrap font-semibold text-mal">bajo el costo</small>
                          )}
                        </span>
                      ) : (
                        <PrecioRenglon p={r.producto} especial={esEspecial(r.producto)} />
                      )}
                    </td>
                    <td className="text-right font-semibold">{pesos(r.cantidad * cobraDe(r))}</td>
                    <td className="text-right">
                      <Boton chico variante="fantasma" onClick={() => setCarrito((c) => c.filter((x) => x.producto.id !== r.producto.id))} aria-label="Quitar"><Trash2 size={14} /></Boton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabla>
          </div>
        </Panel>

        <Panel titulo="Cerrar la venta">
          <div className="flex flex-col gap-3">
            <Campo etiqueta="Cliente">
              <div className="flex gap-1.5">
                <BuscadorLista
                  opciones={clientesActivos}
                  clave={(c) => c.id}
                  texto={(c) => `${c.nombre} ${c.zona} ${c.direccion} ${c.telefono}`}
                  etiqueta={(c) => `${c.nombre}${c.zona ? ` · ${c.zona}` : ''}`}
                  valor={clienteId}
                  onElegir={(id) => elegirCliente(id)}
                  textoVacio="Sin cliente · venta de mostrador"
                />
                {creaClientes && (
                  <Boton type="button" onClick={() => setNuevoCliente(true)} title="Nuevo cliente">
                    <Plus size={16} /> Nuevo
                  </Boton>
                )}
              </div>
            </Campo>
            {conEspecial && (
              <Aviso tono="aviso">
                <b>{clienteSel!.nombre}</b> tiene precio especial: los productos que lo tienen ya figuran con ese precio.
              </Aviso>
            )}
            <SelectorFormaPago valor={forma} formas={FORMAS_AL_VENDER} onElegir={(f) => { setError(null); setForma(f) }} />
            {parteCuenta > 0 && clienteSel && clienteSel.saldo > 0 && (
              <Aviso tono={clienteSel.estado === 'vencida' ? 'mal' : 'aviso'}>
                {clienteSel.nombre} ya debe <b>{pesos(clienteSel.saldo)}</b>{clienteSel.estado === 'vencida' ? ' y tiene cuenta vencida' : ''}. Con esta venta pasaría a {pesos(clienteSel.saldo + parteCuenta)}.
              </Aviso>
            )}
            <Campo etiqueta="Nota" ayuda="Opcional. Sale en el comprobante.">
              <Entrada value={nota} onChange={(e) => setNota(e.target.value)} />
            </Campo>
            <div className="border-t border-borde pt-3">
              {ajuste !== 0 && (
                <div className="mb-1 text-sm">
                  <div className="flex justify-between gap-2 text-tinta-2"><span>Suma de productos</span><span className="whitespace-nowrap">{pesos(suma)}</span></div>
                  <div className="flex justify-between gap-2 font-semibold text-aviso"><span>{ajuste < 0 ? 'Descuento' : 'Recargo'}</span><span className="whitespace-nowrap">{ajuste < 0 ? '−' : '+'} {pesos(Math.abs(ajuste))}</span></div>
                </div>
              )}
              <div className="flex flex-wrap items-end justify-between gap-x-2">
                <span className="text-sm text-tinta-2">{carrito.length} {carrito.length === 1 ? 'producto' : 'productos'}</span>
                {cambiaPrecios && carrito.length > 0 ? (
                  <span className="ml-auto"><ImporteEditable grande valor={total} onCambiar={(n) => { setError(null); setTotalMano(n === suma ? null : { valor: n, sobre: suma }) }} etiqueta="Total a cobrar" /></span>
                ) : (
                  <span className="ml-auto font-titulo text-[28px] font-semibold tracking-tight">{pesos(total)}</span>
                )}
              </div>
              {cambiaPrecios && carrito.length > 0 && (
                <div className="mt-1 text-right text-xs text-tinta-2">
                  {totalPuesto != null ? (
                    <button type="button" className="text-azul hover:underline" onClick={() => setTotalMano(null)}>Volver al total calculado</button>
                  ) : (
                    'Podés escribir otro total o cambiar el precio de un producto. Vale solo para esta venta.'
                  )}
                </div>
              )}
            </div>
            {totalMano && totalMano.sobre !== suma && (
              <Aviso tono="aviso">Cambiaste los productos y el total volvió al calculado. Si hace falta, escribilo de nuevo.</Aviso>
            )}
            {cambiaPrecios && carrito.length > 0 && total < costoTotal && (
              <Aviso tono="aviso">Con este total la venta queda por debajo del costo ({pesos(costoTotal)}).</Aviso>
            )}
            {forma === 'combinado' && carrito.length > 0 && <PagoCombinado total={total} valores={combinado} onCambiar={(v) => { setError(null); setCombinado(v) }} />}
            {parteEfectivo > 0 && carrito.length > 0 && (
              <Vuelto total={parteEfectivo} texto={pagaCon} onCambiar={setPagaCon} ayuda={forma === 'combinado' ? 'Escribí con cuánto paga la parte en efectivo y te digo el vuelto.' : undefined} />
            )}
            <DestinoPago forma={forma} cliente={clienteSel} total={total} combinado={reparto} />
            <Boton variante="primario" className="w-full py-2.75" onClick={confirmarVenta} cargando={confirmar.isPending} disabled={carrito.length === 0}>
              Confirmar venta
            </Boton>
            <div className="text-xs text-tinta-2">La cuenta corriente necesita un cliente. Efectivo y transferencia pueden ir sin cliente. <b>Combinado</b> es para cuando paga con más de un medio. <b>A definir</b> es para lo que sale al reparto sin saber cómo paga: se carga cuando vuelve.</div>
            {error && <div className="rounded-lg bg-mal-tinte px-3 py-2 text-[13px] text-mal">{error}</div>}
          </div>
        </Panel>
      </div>
      )}

      <PagosADefinir />

      <Panel
        titulo={
          <>
            {diaVisto ? `Ventas del ${diaLargo(diaVisto)}` : rango === 'hoy' ? 'Ventas de hoy' : rango === '7' ? 'Ventas de los últimos 7 días' : 'Ventas de los últimos 30 días'}
            <span className="text-[13px] font-normal text-mudo">{pesos(totalRango)}{gananciaRango != null ? ` · ganancia ${pesos(gananciaRango)}` : ''}</span>
          </>
        }
        extra={
          <div className="hidden flex-wrap justify-end gap-1 sm:flex">{controlesLista}</div>
        }
      >
        <div className="mb-2.5 flex flex-wrap gap-1 sm:hidden">{controlesLista}</div>
        {ventas.isLoading && <Vacio>Cargando…</Vacio>}
        {ventas.data?.length === 0 && <Vacio>{rango === 'dia' ? 'Ese día no hubo ventas.' : 'Todavía no hay ventas en este período.'}</Vacio>}
        {porDia.length > 0 && (
          <div className="mb-3">
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
              {porDia.map((d) => (
                <button
                  key={d.dia}
                  type="button"
                  aria-pressed={diaMarcado === d.dia}
                  title={diaMarcado === d.dia ? 'Volver a ver todos los días' : 'Ver solo las ventas de este día'}
                  onClick={() => setDiaMarcado(diaMarcado === d.dia ? null : d.dia)}
                  className={`rounded-lg border px-2.5 py-1.5 text-left ${diaMarcado === d.dia ? 'border-azul bg-azul-tinte' : 'border-borde bg-white hover:border-tinta-3'}`}
                >
                  <span className="block text-[12px] text-tinta-3 first-letter:uppercase">{d.dia === hoy ? 'Hoy' : diaCorto(d.dia)}</span>
                  <b className="block whitespace-nowrap">{pesos(d.total)}</b>
                  <span className="block text-[12px] text-tinta-2">{d.cantidad} {d.cantidad === 1 ? 'venta' : 'ventas'}</span>
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-tinta-3">
              {diaMarcado ? (
                <button type="button" className="text-azul hover:underline" onClick={() => setDiaMarcado(null)}>Volver a ver todos los días</button>
              ) : (
                'Tocá un día para ver solo sus ventas.'
              )}
            </p>
          </div>
        )}
        {lista.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-tinta-2">
            <span>
              <b className="text-tinta">{confirmadas.length}</b> {confirmadas.length === 1 ? 'venta' : 'ventas'}
              {lista.length > confirmadas.length && ` (y ${lista.length - confirmadas.length} anulada${lista.length - confirmadas.length === 1 ? '' : 's'})`}
            </span>
            {porForma.map((x) => (
              <span key={x.forma}>
                {NOMBRE_FORMA_PAGO[x.forma]}: <b className="text-tinta">{pesos(x.total)}</b>
              </span>
            ))}
            <button type="button" className="text-azul hover:underline" onClick={() => setAbiertas(abiertas.size === lista.length ? new Set() : new Set(lista.map((v) => v.id)))}>
              {abiertas.size === lista.length ? 'Cerrar todos los detalles' : 'Ver el detalle de todas'}
            </button>
          </div>
        )}
        {lista.length > 0 && (
          <Tabla>
            <thead>
              <tr>
                <th>Fecha</th>
                {todas && <th>Sucursal</th>}
                <th>Cliente</th>
                <th>Detalle</th>
                <th>Pago</th>
                <th className="text-right!">Total</th>
                {veCostos && <th className="text-right!">Ganancia</th>}
                <th>Quién</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((v) => (
                <Fragment key={v.id}>
                <tr className={v.estado === 'anulada' ? 'opacity-60' : ''}>
                  <td className="whitespace-nowrap">
                    {fechaHora(v.fecha)}
                    <small className="block text-mudo">N.º {v.numero}</small>
                    {v.estado === 'confirmada' && (
                      <button type="button" className="mt-0.5 flex items-center gap-1 text-[12px] font-semibold text-azul hover:underline" onClick={() => setComprobante(v.id)} title="Abrir el comprobante para imprimirlo de nuevo">
                        <Printer size={12} /> Reimprimir
                      </button>
                    )}
                  </td>
                  {todas && <td className="whitespace-nowrap">{v.sucursal}</td>}
                  <td>{v.cliente ?? <Insignia tono="neutro">Sin cliente</Insignia>}</td>
                  <td className="max-w-[300px] text-tinta-2">
                    <button type="button" className="flex w-full min-w-0 items-center gap-1 text-left hover:text-tinta" onClick={() => alternar(v.id)} aria-expanded={abiertas.has(v.id)} title="Ver el detalle">
                      {abiertas.has(v.id) ? <ChevronDown size={15} className="shrink-0" /> : <ChevronRight size={15} className="shrink-0" />}
                      <span className="truncate">{v.detalle}</span>
                    </button>
                  </td>
                  <td className="whitespace-nowrap">
                    <Insignia tono={v.pago_cuenta_corriente > 0 || v.forma_pago === 'a_definir' ? 'aviso' : 'neutro'}>{NOMBRE_FORMA_PAGO[v.forma_pago]}</Insignia>
                    {v.forma_pago === 'combinado' && FORMAS_COBRO.filter((m) => pagosDeVenta(v)[m] > 0).map((m) => (
                      <small key={m} className="mt-0.5 block text-tinta-2">{NOMBRE_FORMA_PAGO[m]} {pesos(pagosDeVenta(v)[m])}</small>
                    ))}
                    {manejaCaja && v.estado === 'confirmada' && v.forma_pago === 'a_definir' && (
                      <button type="button" className="mt-0.5 block text-[12px] font-semibold text-azul hover:underline" onClick={() => setCargandoPago(v)} title="Cargar cómo pagó">Cargar pago</button>
                    )}
                    {corrige && v.estado === 'confirmada' && v.forma_pago !== 'a_definir' && (v.dia === hoy || anulaAntiguas) && (
                      <button type="button" className="mt-0.5 block text-[12px] text-azul hover:underline" onClick={() => setCorrigiendo(v)} title="Corregir la forma de pago">Corregir</button>
                    )}
                  </td>
                  <td className="text-right font-semibold whitespace-nowrap">
                    {v.estado === 'anulada' ? <s>{pesos(v.total)}</s> : pesos(v.total)}
                    {v.estado === 'anulada' && <small className="block font-normal text-mal">Anulada</small>}
                    {v.precio_a_mano && <small className="block font-normal text-aviso">Precio a mano</small>}
                  </td>
                  {veCostos && <td className="text-right">{v.estado === 'anulada' ? '—' : pesos(v.ganancia)}</td>}
                  <td className="whitespace-nowrap text-tinta-2">{v.usuario ?? '—'}</td>
                  <td className="text-right whitespace-nowrap">
                    <Boton chico onClick={() => setComprobante(v.id)} title="Ver el comprobante y reimprimirlo" aria-label={`Comprobante de la venta N.º ${v.numero}`}><Printer size={14} /></Boton>{' '}
                    {anula && v.estado === 'confirmada' && (
                      <Boton chico variante="fantasma" onClick={() => setAnulando(v)} title="Anular venta"><XCircle size={14} /></Boton>
                    )}
                  </td>
                </tr>
                {abiertas.has(v.id) && (
                  <tr>
                    <td colSpan={columnas} className="bg-fondo/60">
                      <DetalleVenta venta={v} />
                    </td>
                  </tr>
                )}
                </Fragment>
              ))}
            </tbody>
          </Tabla>
        )}
      </Panel>

      {comprobante && <Comprobante ventaId={comprobante} onCerrar={() => setComprobante(null)} />}
      {anulando && <AnularVenta venta={anulando} onCerrar={() => setAnulando(null)} />}
      {corrigiendo && <CorregirFormaPago venta={corrigiendo} clientes={clientesActivos} onCerrar={() => setCorrigiendo(null)} />}
      {cargandoPago && <CargarPagoVenta venta={cargandoPago} clientes={clientesActivos} onCerrar={() => setCargandoPago(null)} />}
      {avisoContado && clienteSel && forma && (
        <Modal
          titulo="Este cliente es de cuenta corriente"
          onCerrar={() => setAvisoContado(false)}
          ancho="sm"
          pie={
            <>
              <Boton onClick={() => registrar(forma)}>Sí, pagó con {NOMBRE_FORMA_PAGO[forma].toLowerCase()}</Boton>
              <Boton variante="primario" onClick={() => registrar('cuenta_corriente')}>Va a la cuenta corriente</Boton>
            </>
          }
        >
          <p className="text-[15px]">
            <b>{clienteSel.nombre}</b> compra en cuenta corriente y esta venta de <b>{pesos(total)}</b> está marcada como <b>{NOMBRE_FORMA_PAGO[forma].toLowerCase()}</b>.
          </p>
          <p className="mt-2 text-[15px]">¿Pagó ahora o va a la cuenta?</p>
        </Modal>
      )}
      {nuevoCliente && <FormularioCliente cliente={null} onCerrar={() => setNuevoCliente(false)} onGuardado={(id, d) => elegirCliente(id, d.cuenta_corriente)} />}
    </>
  )
}

function DetalleVenta({ venta }: { venta: VentaVista }) {
  const items = useVentaItems(venta.id)
  if (items.isLoading) return <Vacio>Cargando…</Vacio>
  if (items.error) return <Vacio>No se pudo cargar el detalle. Probá de nuevo.</Vacio>
  // En el celular la tabla de ventas se desplaza de costado: el detalle queda fijo al ancho de la pantalla.
  return (
    <div className="sticky left-0 max-w-[calc(100vw-4.5rem)] py-1 md:max-w-none">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left text-[11px] tracking-[0.1em] text-mudo uppercase">
            <th className="py-1 font-medium">Producto</th>
            <th className="py-1 text-right font-medium">Cantidad</th>
            <th className="py-1 pl-2 text-right font-medium">Precio</th>
            <th className="py-1 pl-2 text-right font-medium">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {(items.data ?? []).map((i) => (
            <tr key={i.id}>
              <td className="py-0.5">{i.descripcion} <span className="text-tinta-3">({i.unidad})</span></td>
              <td className="py-0.5 text-right">{i.cantidad}</td>
              <td className="py-0.5 pl-2 text-right whitespace-nowrap">
                {i.precio_especial && <span className="mr-1 text-[11px] font-semibold text-aviso">especial</span>}
                {i.precio_lista != null && <span className="mr-1 text-[11px] font-semibold text-aviso">a mano · <s className="font-normal text-tinta-3">{pesos(i.precio_lista)}</s></span>}
                {pesos(i.precio_unitario)}
              </td>
              <td className="py-0.5 pl-2 text-right font-semibold whitespace-nowrap">{pesos(i.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {Boolean(venta.ajuste) && (
        <div className="mt-1 text-[12.5px] text-tinta-2">
          Suma de los productos {pesos(venta.total - venta.ajuste)} · <b className="text-aviso">{venta.ajuste < 0 ? 'descuento' : 'recargo'} a mano de {pesos(Math.abs(venta.ajuste))}</b> · total cobrado {pesos(venta.total)}
        </div>
      )}
      {venta.vence_el && <div className="mt-1 text-[12.5px] text-tinta-2">Vence el {fecha(venta.vence_el)}</div>}
      {venta.nota && <div className="mt-1 text-[12.5px] text-tinta-2">Nota: {venta.nota}</div>}
      {venta.forma_pago === 'a_definir' && venta.estado === 'confirmada' && (
        <div className="mt-1 text-[12.5px] font-semibold text-aviso">Pago a definir: todavía no entró en la caja ni en la cuenta corriente.</div>
      )}
      {venta.forma_pago_anterior === 'a_definir' && (
        <div className="mt-1 text-[12.5px] text-tinta-2">
          Salió con el pago a definir. Se cargó {NOMBRE_FORMA_PAGO[venta.forma_pago].toLowerCase()}{venta.forma_pago_corregida_en ? ` el ${fechaHora(venta.forma_pago_corregida_en)}` : ''}{venta.forma_pago_corregida_por_nombre ? `, por ${venta.forma_pago_corregida_por_nombre}` : ''}.
        </div>
      )}
      {venta.forma_pago_anterior && venta.forma_pago_anterior !== 'a_definir' && (
        <div className="mt-1 text-[12.5px] text-tinta-2">
          Forma de pago corregida{venta.forma_pago_corregida_por_nombre ? ` por ${venta.forma_pago_corregida_por_nombre}` : ''}: estaba en {NOMBRE_FORMA_PAGO[venta.forma_pago_anterior].toLowerCase()}. {venta.forma_pago_motivo}
        </div>
      )}
      {venta.estado === 'anulada' && (
        <div className="mt-1 text-[12.5px] text-mal">
          Anulada{venta.anulada_por_nombre ? ` por ${venta.anulada_por_nombre}` : ''}{venta.motivo_anulacion ? `: ${venta.motivo_anulacion}` : ''}
        </div>
      )}
    </div>
  )
}

function AnularVenta({ venta, onCerrar }: { venta: VentaVista; onCerrar: () => void }) {
  const anular = useAnularVenta()
  const avisar = useAvisar()
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)

  function confirmar() {
    if (!motivo.trim()) return setError('Escribí el motivo de la anulación.')
    anular.mutate(
      { venta_id: venta.id, motivo: motivo.trim() },
      {
        onSuccess: () => {
          avisar(`Venta N.º ${venta.numero} anulada. El stock volvió a ${venta.sucursal}.`, 'ok')
          onCerrar()
        },
        onError: (e) => setError(mensajeError(e)),
      },
    )
  }

  return (
    <Modal
      titulo={`Anular venta N.º ${venta.numero}`}
      onCerrar={onCerrar}
      ancho="sm"
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="peligro" onClick={confirmar} cargando={anular.isPending}>Anular venta</Boton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-sm text-tinta-2">
          {venta.detalle} · <b className="text-tinta">{pesos(venta.total)}</b> · {pagoEnComprobante(venta)}
          {venta.cliente ? ` · ${venta.cliente}` : ''}
        </div>
        <Aviso tono="aviso">
          El stock vuelve a los mismos lotes de los que salió{venta.pago_cuenta_corriente > 0 ? ` y se descuentan ${pesos(venta.pago_cuenta_corriente)} de la cuenta corriente del cliente` : ''}. La venta queda marcada como anulada; no se borra.
        </Aviso>
        <Campo etiqueta="Motivo">
          <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: el cliente devolvió la mercadería" autoFocus />
        </Campo>
        {error && <div className="rounded-lg bg-mal-tinte px-3 py-2 text-[13px] text-mal">{error}</div>}
      </div>
    </Modal>
  )
}

function hojaVentas(filas: VentaVista[], desde: string, hasta: string, veGanancias: boolean, sucursal: string): HojaExcel<VentaVista> {
  return {
    nombre: 'Ventas',
    titulo: [`El Apache Bebidas · Ventas · ${sucursal}`, desde === hasta ? `Del ${fecha(desde)}` : `Del ${fecha(desde)} al ${fecha(hasta)}`, 'Las ventas anuladas figuran con su estado y no se suman en los informes.'],
    filas,
    columnas: [
      { titulo: 'Día', valor: (v) => v.dia, tipo: 'fecha', ancho: 11 },
      { titulo: 'Hora', valor: (v) => fechaHora(v.fecha).split(', ')[1] ?? '', ancho: 7 },
      { titulo: 'N.º', valor: (v) => v.numero, tipo: 'numero', ancho: 7 },
      { titulo: 'Sucursal', valor: (v) => v.sucursal, ancho: 14 },
      { titulo: 'Cliente', valor: (v) => v.cliente ?? 'Sin cliente', ancho: 26 },
      { titulo: 'Detalle', valor: (v) => v.detalle, ancho: 50 },
      { titulo: 'Forma de pago', valor: (v) => NOMBRE_FORMA_PAGO[v.forma_pago], ancho: 16 },
      { titulo: 'Efectivo', valor: (v) => pagosDeVenta(v).efectivo || null, tipo: 'pesos', ancho: 13 },
      { titulo: 'Transferencia', valor: (v) => pagosDeVenta(v).transferencia || null, tipo: 'pesos', ancho: 13 },
      { titulo: 'Cuenta corriente', valor: (v) => pagosDeVenta(v).cuenta_corriente || null, tipo: 'pesos', ancho: 15 },
      { titulo: 'Descuento o recargo', valor: (v) => v.ajuste || null, tipo: 'pesos', ancho: 13 },
      { titulo: 'Total', valor: (v) => v.total, tipo: 'pesos', ancho: 13 },
      ...(veGanancias ? ([{ titulo: 'Ganancia', valor: (v) => (v.estado === 'anulada' ? null : v.ganancia), tipo: 'pesos', ancho: 13 }] as HojaExcel<VentaVista>['columnas']) : []),
      { titulo: 'Estado', valor: (v) => (v.estado === 'anulada' ? `Anulada: ${v.motivo_anulacion ?? ''}` : 'Confirmada'), ancho: 16 },
      { titulo: 'Atendió', valor: (v) => v.usuario, ancho: 14 },
    ],
  }
}

/** Cartel antes de confirmar: dice a dónde va a parar el importe. */
function DestinoPago({ forma, cliente, total, combinado }: { forma: FormaPago | null; cliente: ClienteVista | null; total: number; combinado: ReturnType<typeof leerCombinado> }) {
  const base = 'rounded-lg border px-3 py-2.5 text-[15px] font-semibold'
  if (!forma) return <div className={`${base} border-borde bg-fondo text-tinta-2`}>Elegí cómo paga el cliente.</div>
  if (forma === 'combinado') {
    const p = combinado.pagos
    if (combinado.error) return <div className={`${base} border-borde bg-fondo text-tinta-2`}>{combinado.error}</div>
    if (p.cuenta_corriente > 0 && !cliente) return <div className={`${base} border-mal bg-mal-tinte text-mal`}>Falta elegir el cliente de la cuenta corriente.</div>
    const ahora = [p.efectivo > 0 && `${pesos(p.efectivo)} en efectivo`, p.transferencia > 0 && `${pesos(p.transferencia)} por transferencia`].filter(Boolean).join(' y ')
    return (
      <div className={`${base} ${p.cuenta_corriente > 0 ? 'border-aviso bg-aviso-tinte text-aviso' : 'border-ok bg-ok-tinte text-ok'}`}>
        Se cobra ahora: {ahora}
        {p.cuenta_corriente > 0 && cliente && <div>Se suma a la cuenta corriente de {cliente.nombre}: {pesos(p.cuenta_corriente)}</div>}
      </div>
    )
  }
  if (forma === 'a_definir') {
    return (
      <div className={`${base} border-aviso bg-aviso-tinte text-aviso`}>
        No se cobra ahora: {pesos(total)} con el pago a definir
        <small className="block text-[12.5px] font-normal">Baja el stock y sale el comprobante, pero no entra en la caja hasta que se cargue cómo pagó.</small>
      </div>
    )
  }
  if (forma !== 'cuenta_corriente') {
    return <div className={`${base} border-ok bg-ok-tinte text-ok`}>Se cobra ahora: {pesos(total)} {forma === 'efectivo' ? 'en efectivo' : 'por transferencia'}</div>
  }
  if (!cliente) return <div className={`${base} border-mal bg-mal-tinte text-mal`}>Falta elegir el cliente de la cuenta corriente.</div>
  return (
    <div className={`${base} border-aviso bg-aviso-tinte text-aviso`}>
      Se suma a la cuenta corriente de {cliente.nombre}: {pesos(total)}
      {!cliente.cuenta_corriente && <small className="block text-[12.5px] font-normal">No está marcado como cliente de cuenta corriente. Fijate que sea el cliente correcto.</small>}
    </div>
  )
}

/**
 * Importe que se puede pisar escribiendo otro: el precio de un renglón o el total de la venta.
 * Al entrar, el campo queda vacío y el importe que había se ve en gris: se escribe de cero y no
 * se mezcla con el anterior. Si se deja vacío, queda el que estaba.
 */
function ImporteEditable({ valor, onCambiar, etiqueta, grande = false }: { valor: number; onCambiar: (n: number) => void; etiqueta: string; grande?: boolean }) {
  const [edicion, setEdicion] = useState<{ texto: string; antes: number } | null>(null)
  const antes = (edicion?.antes ?? valor).toLocaleString('es-AR')
  // Ocupa lo mismo que el importe escrito (los puntos son más angostos que los números):
  // en pantallas chicas no empuja la tabla ni el panel.
  const guia = edicion ? edicion.texto || antes : antes
  const digitos = Math.max(guia.replace(/\D/g, '').length, 2)
  const puntos = guia.length - guia.replace(/\D/g, '').length
  return (
    <span className={`inline-flex items-baseline gap-0.5 whitespace-nowrap font-semibold ${grande ? 'font-titulo text-[28px] tracking-tight' : 'text-sm'}`}>
      $
      <input
        inputMode="numeric"
        aria-label={etiqueta}
        title="Escribí otro importe para esta venta"
        value={edicion ? edicion.texto : antes}
        placeholder={antes}
        style={{ width: `calc(${digitos}ch + ${puntos * 0.3}em + 2px)` }}
        onFocus={() => setEdicion({ texto: '', antes: valor })}
        onChange={(e) => {
          const limpio = e.target.value.replace(/\D/g, '').slice(0, 9)
          const previo = edicion?.antes ?? valor
          setEdicion({ texto: limpio, antes: previo })
          onCambiar(aPesos(limpio) ?? previo)
        }}
        onBlur={() => setEdicion(null)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        className="border-0 border-b border-dashed border-tinta-3 bg-transparent p-0 text-right font-semibold placeholder:text-tinta-3 hover:border-tinta focus:border-solid focus:border-azul focus:outline-none"
      />
    </span>
  )
}

/** Precio de un producto en Vender; con precio especial muestra la etiqueta y el precio normal tachado. */
function PrecioRenglon({ p, especial }: { p: ProductoVista; especial: boolean }) {
  if (!especial) return <b className="whitespace-nowrap">{pesos(p.precio_venta)}</b>
  return (
    <span className="inline-flex flex-col items-end leading-tight">
      <b className="whitespace-nowrap text-aviso">{pesos(p.precio_especial)}</b>
      <small className="whitespace-nowrap text-tinta-3">
        precio especial · <s>{pesos(p.precio_venta)}</s>
      </small>
    </span>
  )
}
