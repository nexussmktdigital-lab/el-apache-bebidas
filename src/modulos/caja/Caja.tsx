import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowUpRight, Lock } from 'lucide-react'
import { usePerfil } from '@/app/AuthProvider'
import { PedirSucursal, useSucursal } from '@/app/Sucursal'
import { Aviso, Boton, Campo, Entrada, Insignia, Panel, Tabla, Vacio } from '@/componentes/ui'
import { Modal } from '@/componentes/Modal'
import { BotonExcel } from '@/componentes/BotonExcel'
import { useAvisar } from '@/componentes/Toast'
import { nombreArchivo, type HojaExcel } from '@/lib/excel'
import { aPesos, fecha, fechaHora, hoyISO, pesos } from '@/lib/formato'
import { puede } from '@/lib/permisos'
import { NOMBRE_FORMA_PAGO, type CajaVista } from '@/tipos/supabase'
import { mensajeError } from '@/modulos/productos/api'
import { useAbrirCaja, useCajaAbierta, useCajaApertura, useCajaMovimientos, useCajasCerradas, useCerrarCaja, useMovimientoCaja } from './api'
import { describirMovimiento, efectivoPropuesto, textoDiferencia } from './textos'
import { AvisoPagosADefinir } from '@/modulos/ventas/PagosADefinir'

export function Caja() {
  const perfil = usePerfil()
  const sucursal = useSucursal()
  const maneja = puede(perfil.rol, 'manejar_caja')
  const administra = puede(perfil.rol, 'administrar_caja')
  const abierta = useCajaAbierta()
  const caja = abierta.data
  const [cargando, setCargando] = useState<'entrada' | 'salida' | null>(null)
  const [cerrando, setCerrando] = useState(false)

  return (
    <>
      <p className="mb-4 text-tinta-2">Las ventas, los cobros y los gastos en efectivo se suman solos a la caja abierta. Al final del día se cuenta la plata, se anota cuánto se retira y se cierra.</p>

      {!sucursal.id && <PedirSucursal titulo="Caja del día" para="ver la caja" />}
      {abierta.isLoading && <Panel><Vacio>Cargando…</Vacio></Panel>}
      {abierta.isError && <Aviso tono="mal">{mensajeError(abierta.error)}</Aviso>}

      {abierta.isSuccess && !caja && (maneja ? <AbrirCaja /> : <Panel titulo="La caja está cerrada"><Vacio>Cuando la abran, acá vas a ver la caja del día. Podés vender y cobrar igual.</Vacio></Panel>)}

      {sucursal.id && abierta.isSuccess && <AvisoPagosADefinir />}

      {caja && (
        <>
          {caja.dia !== hoyISO() && (
            <Aviso tono="aviso">
              Esta caja quedó abierta desde el <b>{fecha(caja.dia)}</b>. {maneja ? 'Contá el efectivo, cerrala y abrí la de hoy.' : 'Avisale a quien la cierra.'}
            </Aviso>
          )}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_1.4fr]">
            <Panel titulo={<>Caja del {fecha(caja.dia)}{sucursal.elige && ` · ${caja.sucursal}`} <Insignia tono="ok">Abierta</Insignia></>}>
              <Resumen caja={caja} />
              {maneja && (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {administra && <Boton onClick={() => setCargando('entrada')}><ArrowDownLeft size={16} /> Entra plata</Boton>}
                  {administra && <Boton onClick={() => setCargando('salida')}><ArrowUpRight size={16} /> Sale plata</Boton>}
                  <Boton variante="primario" className="col-span-2 py-2.75" onClick={() => setCerrando(true)}><Lock size={16} /> Cerrar caja</Boton>
                </div>
              )}
            </Panel>
            <Panel titulo="Movimientos de esta caja"><Movimientos cajaId={caja.id} /></Panel>
          </div>
        </>
      )}

      {administra && <Historial />}

      {caja && cargando && <CargarMovimiento tipo={cargando} onCerrar={() => setCargando(null)} />}
      {caja && cerrando && <CerrarCaja caja={caja} onCerrar={() => setCerrando(false)} />}
    </>
  )
}

function Linea({ nombre, children, fuerte }: { nombre: string; children: ReactNode; fuerte?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1 text-sm ${fuerte ? 'font-semibold' : ''}`}>
      <span className={fuerte ? '' : 'text-tinta-2'}>{nombre}</span>
      <span className="whitespace-nowrap">{children}</span>
    </div>
  )
}

/** Cómo se llega al efectivo que tendría que haber, y aparte lo que no pasa por el cajón. */
function Resumen({ caja: c }: { caja: CajaVista }) {
  return (
    <>
      <div className="mb-2 text-xs text-tinta-2">Abrió {c.abierta_por_nombre ?? '—'} el {fechaHora(c.abierta_en)}</div>
      <Linea nombre="Efectivo al abrir">{pesos(c.efectivo_inicial)}</Linea>
      <Linea nombre="Ventas en efectivo">{pesos(c.ventas)}</Linea>
      <Linea nombre="Cobros en efectivo">{pesos(c.cobros)}</Linea>
      {c.entradas !== 0 && <Linea nombre="Entra plata">{pesos(c.entradas)}</Linea>}
      <Linea nombre="Gastos en efectivo">{pesos(c.gastos)}</Linea>
      {c.devoluciones !== 0 && <Linea nombre="Ventas anuladas">{pesos(c.devoluciones)}</Linea>}
      {c.salidas !== 0 && <Linea nombre="Sale plata">{pesos(c.salidas)}</Linea>}
      <div className="mt-2 flex items-end justify-between gap-3 border-t border-borde pt-3">
        <span className="text-sm text-tinta-2">Efectivo que {c.cerrada_en ? 'tenía' : 'tiene'} que haber</span>
        <span className="font-titulo text-[28px] leading-none font-semibold tracking-tight whitespace-nowrap">{pesos(c.esperado)}</span>
      </div>
      <div className="mt-3 rounded-lg bg-fondo px-3 py-2">
        <div className="text-[11.5px] text-tinta-2">No pasa por el cajón</div>
        <Linea nombre="Ventas por transferencia">{pesos(c.ventas_transferencia)}</Linea>
        <Linea nombre="Cobros por transferencia">{pesos(c.cobros_transferencia)}</Linea>
        <Linea nombre="Ventas en cuenta corriente">{pesos(c.ventas_cuenta_corriente)}</Linea>
      </div>
    </>
  )
}

function Movimientos({ cajaId }: { cajaId: string }) {
  const movimientos = useCajaMovimientos(cajaId)
  const lista = movimientos.data ?? []
  if (movimientos.isLoading) return <Vacio>Cargando…</Vacio>
  if (movimientos.isError) return <Aviso tono="mal">{mensajeError(movimientos.error)}</Aviso>
  if (lista.length === 0) return <Vacio>Todavía no hay movimientos.</Vacio>
  return (
    <Tabla>
      <thead>
        <tr>
          <th>Movimiento</th>
          <th>Pago</th>
          <th className="text-right!">Importe</th>
        </tr>
      </thead>
      <tbody>
        {lista.map((m) => (
          <tr key={m.id}>
            <td>
              {describirMovimiento(m)}
              <small className="block text-tinta-2">{fechaHora(m.fecha)} · {m.usuario ?? '—'}</small>
            </td>
            <td><Insignia tono={m.medio === 'efectivo' ? 'ok' : 'neutro'}>{NOMBRE_FORMA_PAGO[m.medio]}</Insignia></td>
            <td className={`text-right whitespace-nowrap ${m.medio !== 'efectivo' ? 'text-tinta-3' : m.importe < 0 ? 'font-semibold text-mal' : 'font-semibold'}`}>{pesos(m.importe)}</td>
          </tr>
        ))}
      </tbody>
    </Tabla>
  )
}

function Fallo({ children }: { children: ReactNode }) {
  return <div className="rounded-lg bg-mal-tinte px-3 py-2 text-[13px] text-mal" role="alert">{children}</div>
}

function AbrirCaja() {
  const sucursal = useSucursal()
  const apertura = useCajaApertura(true)
  const abrir = useAbrirCaja()
  const avisar = useAvisar()
  // Nulo: todavía no escribió nada, se muestra lo propuesto.
  const [escrito, setEscrito] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const propuesto = efectivoPropuesto(apertura.data)
  const valor = escrito ?? (propuesto == null ? '' : String(propuesto))

  function enviar(e: FormEvent) {
    e.preventDefault()
    const inicial = aPesos(valor)
    if (inicial == null) return setError('Escribí con cuánto efectivo abre. Si no hay nada, poné 0.')
    setError(null)
    abrir.mutate(inicial, { onSuccess: () => avisar(`Caja abierta con ${pesos(inicial)}`, 'ok'), onError: (err) => setError(mensajeError(err)) })
  }

  return (
    <Panel titulo={<>Abrir la caja{sucursal.elige && ` · ${sucursal.nombre}`} <Insignia>Cerrada</Insignia></>}>
      <form onSubmit={enviar} className="flex max-w-[420px] flex-col gap-3">
        {apertura.data && (
          <div className="text-[13px] text-tinta-2">
            En el último cierre ({fechaHora(apertura.data.cerrada_en)}) se contaron <b className="text-tinta">{pesos(apertura.data.efectivo_contado)}</b>
            {apertura.data.efectivo_retirado > 0 ? <> y se retiraron <b className="text-tinta">{pesos(apertura.data.efectivo_retirado)}</b>: quedaron <b className="text-tinta">{pesos(apertura.data.efectivo_contado - apertura.data.efectivo_retirado)}</b>.</> : '.'}
            {apertura.data.sin_caja !== 0 && <> Después, con la caja cerrada, {apertura.data.sin_caja > 0 ? 'entraron' : 'salieron'} <b className="text-tinta">{pesos(Math.abs(apertura.data.sin_caja))}</b> en efectivo.</>}
          </div>
        )}
        <Campo etiqueta="Efectivo que hay en la caja" ayuda="Contalo antes de abrir. Si no coincide con lo propuesto, corregilo.">
          <Entrada inputMode="numeric" value={valor} onChange={(e) => setEscrito(e.target.value)} placeholder="20000" />
        </Campo>
        {error && <Fallo>{error}</Fallo>}
        <Boton type="submit" variante="primario" className="py-2.75" cargando={abrir.isPending} disabled={apertura.isLoading}>Abrir caja</Boton>
      </form>
    </Panel>
  )
}

function CargarMovimiento({ tipo, onCerrar }: { tipo: 'entrada' | 'salida'; onCerrar: () => void }) {
  const cargar = useMovimientoCaja()
  const avisar = useAvisar()
  const [monto, setMonto] = useState('')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const titulo = tipo === 'entrada' ? 'Entra plata' : 'Sale plata'

  function guardar() {
    const n = aPesos(monto)
    if (!n || n <= 0) return setError('Escribí el monto.')
    if (!motivo.trim()) return setError('Escribí el motivo.')
    setError(null)
    cargar.mutate({ tipo, monto: n, motivo: motivo.trim() }, { onSuccess: () => { avisar(`${titulo}: ${pesos(n)}`, 'ok'); onCerrar() }, onError: (e) => setError(mensajeError(e)) })
  }

  return (
    <Modal
      titulo={titulo}
      onCerrar={onCerrar}
      ancho="sm"
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={guardar} cargando={cargar.isPending}>Guardar</Boton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-[13px] text-tinta-2">
          {tipo === 'entrada' ? 'Para plata que se agrega a la caja y no es una venta ni un cobro.' : 'Para retiros o pagos a proveedores. Los gastos en efectivo van en Gastos y se restan solos: no los cargues también acá.'}
        </div>
        <Campo etiqueta="Monto">
          <Entrada inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value)} autoFocus />
        </Campo>
        <Campo etiqueta="Motivo">
          <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={tipo === 'entrada' ? 'Ej.: cambio del banco' : 'Ej.: retiro de Lorenzo'} />
        </Campo>
        {error && <Fallo>{error}</Fallo>}
      </div>
    </Modal>
  )
}

function CerrarCaja({ caja, onCerrar }: { caja: CajaVista; onCerrar: () => void }) {
  const cerrar = useCerrarCaja()
  const avisar = useAvisar()
  const [contado, setContado] = useState('')
  const [queda, setQueda] = useState('')
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const n = aPesos(contado)
  const q = aPesos(queda)
  const diferencia = n == null ? null : n - caja.esperado
  const retiro = n == null || q == null || q > n ? null : n - q

  function confirmar() {
    if (n == null || n < 0) return setError('Escribí cuánto efectivo contaste. Si no hay nada, poné 0.')
    if (q == null || q < 0) return setError('Escribí cuánto efectivo queda en la caja. Si se retira todo, poné 0.')
    if (q > n) return setError('No puede quedar en la caja más efectivo del que contaste.')
    if (diferencia !== 0 && !nota.trim()) return setError('Hay diferencia: escribí una nota con lo que pasó.')
    setError(null)
    cerrar.mutate(
      { caja_id: caja.id, contado: n, queda: q, nota: nota.trim() },
      { onSuccess: (d) => { avisar(`Caja cerrada. ${textoDiferencia(d)}. ${n - q > 0 ? `Se retiraron ${pesos(n - q)} y quedan ${pesos(q)}` : `Quedan ${pesos(q)} en la caja`}.`, d === 0 ? 'ok' : 'mal'); onCerrar() }, onError: (e) => setError(mensajeError(e)) },
    )
  }

  return (
    <Modal
      titulo={`Cerrar la caja del ${fecha(caja.dia)}`}
      onCerrar={onCerrar}
      ancho="sm"
      pie={
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={confirmar} cargando={cerrar.isPending}>Cerrar caja</Boton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <AvisoPagosADefinir conEnlace={false} />
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-tinta-2">Tiene que haber</span>
          <b className="font-titulo text-lg">{pesos(caja.esperado)}</b>
        </div>
        <Campo etiqueta="Efectivo contado" ayuda="Todo lo que hay en el cajón, incluido el cambio.">
          <Entrada inputMode="numeric" value={contado} onChange={(e) => setContado(e.target.value)} autoFocus />
        </Campo>
        {diferencia != null && (
          <div className={`rounded-lg px-3 py-2.5 text-center font-semibold ${diferencia === 0 ? 'bg-ok-tinte text-ok' : 'bg-mal-tinte text-mal'}`} aria-live="polite">{textoDiferencia(diferencia)}</div>
        )}
        <Campo etiqueta="Efectivo que queda en la caja" ayuda="Lo que se deja para abrir mañana. El resto se retira. Si se retira todo, poné 0.">
          <Entrada inputMode="numeric" value={queda} onChange={(e) => setQueda(e.target.value)} />
        </Campo>
        {n != null && q != null && (
          <div className={`rounded-lg px-3 py-2.5 text-center font-semibold ${retiro == null ? 'bg-mal-tinte text-mal' : 'bg-fondo text-tinta'}`} aria-live="polite">
            {retiro == null ? 'No puede quedar más de lo que contaste' : retiro === 0 ? 'No se retira nada' : `Se retiran ${pesos(retiro)}`}
          </div>
        )}
        <Campo etiqueta={diferencia ? 'Nota (obligatoria)' : 'Nota'} ayuda={diferencia ? 'Contá de nuevo antes de cerrar. Si sigue la diferencia, escribí qué pasó.' : 'Opcional.'}>
          <Entrada value={nota} onChange={(e) => setNota(e.target.value)} />
        </Campo>
        <div className="text-xs text-tinta-2">Una caja cerrada no se puede modificar ni volver a abrir.</div>
        {error && <Fallo>{error}</Fallo>}
      </div>
    </Modal>
  )
}

function InsigniaDiferencia({ d }: { d: number }) {
  return <Insignia tono={d === 0 ? 'ok' : 'mal'}>{textoDiferencia(d)}</Insignia>
}

function Historial() {
  const sucursal = useSucursal()
  const cerradas = useCajasCerradas(true)
  const [detalle, setDetalle] = useState<CajaVista | null>(null)
  const lista = cerradas.data ?? []
  return (
    <Panel titulo="Cajas anteriores" className="mt-0.5" extra={<BotonExcel archivo={nombreArchivo('cajas', hoyISO())} disabled={lista.length === 0} hojas={() => [hojaCajas(lista, sucursal.nombre)]} />}>
      {cerradas.isLoading && <Vacio>Cargando…</Vacio>}
      {cerradas.isSuccess && lista.length === 0 && <Vacio>Todavía no se cerró ninguna caja.</Vacio>}
      {lista.length > 0 && (
        <Tabla>
          <thead>
            <tr>
              <th>Día</th>
              {!sucursal.id && <th>Sucursal</th>}
              <th className="text-right!">Al abrir</th>
              <th className="text-right!">Tenía que haber</th>
              <th className="text-right!">Contado</th>
              <th className="text-right!">Retirado</th>
              <th className="text-right!">Quedó</th>
              <th>Diferencia</th>
              <th>Abrió / cerró</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => (
              <tr key={c.id}>
                <td className="whitespace-nowrap">{fecha(c.dia)}</td>
                {!sucursal.id && <td className="whitespace-nowrap">{c.sucursal}</td>}
                <td className="text-right whitespace-nowrap">{pesos(c.efectivo_inicial)}</td>
                <td className="text-right whitespace-nowrap">{pesos(c.esperado)}</td>
                <td className="text-right font-semibold whitespace-nowrap">{pesos(c.efectivo_contado)}</td>
                <td className="text-right whitespace-nowrap">{pesos(c.efectivo_retirado)}</td>
                <td className="text-right whitespace-nowrap">{pesos((c.efectivo_contado ?? 0) - c.efectivo_retirado)}</td>
                <td className="max-w-[260px]">
                  <InsigniaDiferencia d={c.diferencia ?? 0} />
                  {c.nota_cierre && <small className="block text-tinta-2">{c.nota_cierre}</small>}
                </td>
                <td className="text-tinta-2">{c.abierta_por_nombre ?? '—'} / {c.cerrada_por_nombre ?? '—'}</td>
                <td className="text-right"><Boton chico onClick={() => setDetalle(c)}>Ver</Boton></td>
              </tr>
            ))}
          </tbody>
        </Tabla>
      )}
      {detalle && (
        <Modal titulo={`Caja del ${fecha(detalle.dia)} · ${detalle.sucursal}`} onCerrar={() => setDetalle(null)} pie={<Boton onClick={() => setDetalle(null)}>Cerrar</Boton>}>
          <Resumen caja={detalle} />
          <div className="mt-3">
            <Linea nombre="Efectivo contado" fuerte>{pesos(detalle.efectivo_contado)}</Linea>
            <Linea nombre="Retirado al cerrar">{pesos(detalle.efectivo_retirado)}</Linea>
            <Linea nombre="Quedó en la caja">{pesos((detalle.efectivo_contado ?? 0) - detalle.efectivo_retirado)}</Linea>
            <Linea nombre={`Cerró ${detalle.cerrada_por_nombre ?? '—'} el ${fechaHora(detalle.cerrada_en)}`}><InsigniaDiferencia d={detalle.diferencia ?? 0} /></Linea>
            {detalle.nota_cierre && <div className="text-sm text-tinta-2">Nota: {detalle.nota_cierre}</div>}
          </div>
          <h4 className="mt-4 mb-1 text-sm font-semibold">Movimientos</h4>
          <Movimientos cajaId={detalle.id} />
        </Modal>
      )}
    </Panel>
  )
}

function hojaCajas(filas: CajaVista[], sucursal: string): HojaExcel<CajaVista> {
  const plata = (titulo: string, valor: (c: CajaVista) => number | null) => ({ titulo, valor, tipo: 'pesos' as const, ancho: Math.max(13, titulo.length + 2) })
  return {
    nombre: 'Cajas',
    titulo: [`El Apache Bebidas · Cajas cerradas · ${sucursal}`, 'Lo que sale de la caja figura en negativo. Diferencia: positiva sobra, negativa falta.'],
    filas,
    columnas: [
      { titulo: 'Día', valor: (c) => c.dia, tipo: 'fecha', ancho: 11 },
      { titulo: 'Sucursal', valor: (c) => c.sucursal, ancho: 14 },
      plata('Al abrir', (c) => c.efectivo_inicial),
      plata('Ventas efectivo', (c) => c.ventas),
      plata('Cobros efectivo', (c) => c.cobros),
      plata('Entra plata', (c) => c.entradas),
      plata('Gastos efectivo', (c) => c.gastos),
      plata('Ventas anuladas', (c) => c.devoluciones),
      plata('Sale plata', (c) => c.salidas),
      plata('Tenía que haber', (c) => c.esperado),
      plata('Contado', (c) => c.efectivo_contado),
      plata('Diferencia', (c) => c.diferencia),
      plata('Retirado', (c) => c.efectivo_retirado),
      plata('Quedó en la caja', (c) => (c.efectivo_contado ?? 0) - c.efectivo_retirado),
      plata('Ventas transferencia', (c) => c.ventas_transferencia),
      plata('Cobros transferencia', (c) => c.cobros_transferencia),
      plata('Ventas cuenta corriente', (c) => c.ventas_cuenta_corriente),
      { titulo: 'Abrió', valor: (c) => c.abierta_por_nombre, ancho: 14 },
      { titulo: 'Cerró', valor: (c) => c.cerrada_por_nombre, ancho: 14 },
      { titulo: 'Nota', valor: (c) => c.nota_cierre, ancho: 34 },
    ],
  }
}
