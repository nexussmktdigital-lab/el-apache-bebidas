import { useMemo, useState } from 'react'
import { useSucursal } from '@/app/Sucursal'
import { Boton, Campo, Entrada, Panel, Selector, Tabla, Vacio, Aviso } from '@/componentes/ui'
import { BotonExcel } from '@/componentes/BotonExcel'
import { fecha, hoyISO, pesos, porcentaje } from '@/lib/formato'
import { nombreArchivo, type HojaExcel } from '@/lib/excel'
import { useProductos } from '@/modulos/productos/api'
import { enSucursal, valorStock } from '@/modulos/productos/stock'
import type { BalanceFila } from '@/tipos/supabase'
import { periodoAnterior, periodoDesde, porMes, totalizar, useBalance, useBalancePorSucursal, variacion } from './api'
import { Comisiones } from './Comisiones'

type Vista = 'dia' | 'mes'
type Comparar = 'anterior' | 'otra' | 'no'
type Totales = ReturnType<typeof totalizar>

function restarDias(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10)
}
function primerDiaMes(iso: string, mesesAtras = 0): string {
  const [y, m] = iso.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 - mesesAtras, 1))
  return d.toISOString().slice(0, 10)
}
function ultimoDiaMes(iso: string): string {
  const [y, m] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
function nombreMes(aaaaMm: string): string {
  const [y, m] = aaaaMm.split('-').map(Number)
  return `${MESES[m - 1]} ${y}`
}

export function Informes() {
  const hoy = hoyISO()
  const sucursal = useSucursal()
  const [desde, setDesde] = useState(primerDiaMes(hoy))
  const [hasta, setHasta] = useState(hoy)
  const [vista, setVista] = useState<Vista>('dia')
  const balance = useBalance(desde, hasta)
  const porSucursal = useBalancePorSucursal(desde, hasta)
  const productos = useProductos()
  const stockDe = (id: string | null) => valorStock((productos.data ?? []).map((p) => enSucursal(p, id))).valor_costo
  const [comparar, setComparar] = useState<Comparar>('anterior')
  const [otraDesde, setOtraDesde] = useState(primerDiaMes(hoy, 12))
  const rangoValido = desde <= hasta
  const cmp = rangoValido ? (comparar === 'otra' ? periodoDesde(otraDesde, desde, hasta) : periodoAnterior(desde, hasta)) : null
  const balanceCmp = useBalance(cmp?.desde ?? desde, cmp?.hasta ?? hasta, comparar !== 'no' && cmp != null)
  const totalCmp = useMemo(() => (comparar !== 'no' && balanceCmp.data ? totalizar(balanceCmp.data) : null), [balanceCmp.data, comparar])

  const filas = useMemo(() => {
    const todas = balance.data ?? []
    const conMovimiento = todas.filter((f) => f.ventas_cantidad > 0 || f.gastos_cantidad > 0)
    return vista === 'mes' ? porMes(todas) : conMovimiento
  }, [balance.data, vista])
  const total = useMemo(() => totalizar(balance.data ?? []), [balance.data])
  const margen = total.ventas > 0 ? (total.ganancia_bruta / total.ventas) * 100 : null
  const dias = balance.data?.length ?? 0

  const presets: Array<[string, () => void]> = [
    ['Hoy', () => { setDesde(hoy); setHasta(hoy); setVista('dia') }],
    ['Últimos 7 días', () => { setDesde(restarDias(hoy, 6)); setHasta(hoy); setVista('dia') }],
    ['Este mes', () => { setDesde(primerDiaMes(hoy)); setHasta(hoy); setVista('dia') }],
    ['Mes anterior', () => { const d = primerDiaMes(hoy, 1); setDesde(d); setHasta(ultimoDiaMes(d)); setVista('dia') }],
    ['Últimos 30 días', () => { setDesde(restarDias(hoy, 29)); setHasta(hoy); setVista('dia') }],
    ['Este año', () => { setDesde(`${hoy.slice(0, 4)}-01-01`); setHasta(hoy); setVista('mes') }],
  ]

  const conceptos = CONCEPTOS.map((c) => ({ ...c, valor: total[c.clave], antes: totalCmp ? totalCmp[c.clave] : null }))
  const nombreCmp = cmp ? `${fecha(cmp.desde)} al ${fecha(cmp.hasta)}` : ''

  return (
    <>
      <p className="mb-4 text-tinta-2">Balance diario o mensual, con el rango de fechas que elijas. Las ventas anuladas y los gastos anulados no cuentan. Estás viendo <b>{sucursal.id ? sucursal.nombre : 'todas las sucursales juntas'}</b>.</p>

      <Panel>
        <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-end">
          <div className="flex flex-wrap gap-1">
            {presets.map(([n, fn]) => (
              <Boton key={n} chico onClick={fn}>{n}</Boton>
            ))}
          </div>
          <Campo etiqueta="Desde">
            <Entrada type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
          </Campo>
          <Campo etiqueta="Hasta">
            <Entrada type="date" value={hasta} min={desde} max={hoy} onChange={(e) => setHasta(e.target.value)} />
          </Campo>
          <Campo etiqueta="Comparar con">
            <Selector value={comparar} onChange={(e) => setComparar(e.target.value as Comparar)}>
              <option value="anterior">Período anterior</option>
              <option value="otra">Otra fecha</option>
              <option value="no">Sin comparar</option>
            </Selector>
          </Campo>
          {comparar === 'otra' && (
            <Campo etiqueta="Que empiece el">
              <Entrada type="date" value={otraDesde} max={hoy} onChange={(e) => e.target.value && setOtraDesde(e.target.value)} />
            </Campo>
          )}
          <div className="flex gap-1 rounded-lg bg-fondo p-1 text-sm md:ml-auto">
            {(['dia', 'mes'] as const).map((v) => (
              <button key={v} type="button" onClick={() => setVista(v)} className={`rounded-md px-3 py-1.5 font-medium ${vista === v ? 'bg-white text-azul shadow-tarjeta' : 'text-tinta-2'}`}>
                {v === 'dia' ? 'Por día' : 'Por mes'}
              </button>
            ))}
          </div>
          <BotonExcel
            chico={false}
            archivo={nombreArchivo('balance', `${desde}-al-${hasta}`)}
            disabled={!balance.data || !rangoValido}
            hojas={() => hojasBalance({ sucursal: sucursal.nombre, porSucursal, desde, hasta, total, cmp: totalCmp && cmp ? { ...cmp, total: totalCmp } : null, filas, vista })}
          />
        </div>
        {comparar !== 'no' && cmp && <div className="mt-2 text-xs text-tinta-2">Se compara con el {nombreCmp}.</div>}
      </Panel>

      {desde > hasta && <Aviso tono="mal">La fecha "desde" tiene que ser anterior a "hasta".</Aviso>}

      {porSucursal && rangoValido && (
        <Panel titulo="Por sucursal">
          <Tabla>
            <thead>
              <tr>
                <th>Concepto</th>
                {porSucursal.map((s) => <th key={s.id} className="text-right!">{s.nombre}</th>)}
                <th className="text-right!">Total</th>
              </tr>
            </thead>
            <tbody>
              {CONCEPTOS.map((c) => (
                <tr key={c.clave}>
                  <td className={c.destacado ? 'font-semibold' : ''}>{c.nombre}</td>
                  {porSucursal.map((s) => <td key={s.id} className={`text-right ${s.total[c.clave] < 0 ? 'text-mal' : ''}`}>{pesos(s.total[c.clave])}</td>)}
                  <td className="text-right font-semibold">{pesos(total[c.clave])}</td>
                </tr>
              ))}
              <tr>
                <td>Cantidad de ventas</td>
                {porSucursal.map((s) => <td key={s.id} className="text-right">{s.total.ventas_cantidad}</td>)}
                <td className="text-right font-semibold">{total.ventas_cantidad}</td>
              </tr>
              <tr>
                <td>Stock de hoy, a costo</td>
                {porSucursal.map((s) => <td key={s.id} className="text-right">{pesos(stockDe(s.id))}</td>)}
                <td className="text-right font-semibold">{pesos(stockDe(null))}</td>
              </tr>
            </tbody>
          </Tabla>
        </Panel>
      )}

      <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
        <Panel className="min-w-0" titulo={`Balance · ${fecha(desde)} al ${fecha(hasta)}`}>
          {balance.isLoading && <Vacio>Cargando…</Vacio>}
          {balance.data && (
            <>
              <Tabla>
                <tbody>
                  {conceptos.map((c) => (
                    <tr key={c.clave}>
                      <td className={c.destacado ? 'font-semibold' : ''}>{c.nombre}</td>
                      <td className={`text-right font-semibold ${c.clave === 'resultado' ? (c.valor >= 0 ? 'text-ok' : 'text-mal') : ''}`}>
                        {pesos(c.valor)}
                        {c.antes != null && <Diferencia ahora={c.valor} antes={c.antes} subirEsBueno={c.subirEsBueno} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Tabla>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[13px] text-tinta-2">
                <div>Ventas: <b className="text-tinta">{total.ventas_cantidad}</b>{totalCmp && <span className="text-mudo"> (antes {totalCmp.ventas_cantidad})</span>}</div>
                <div>Margen bruto: <b className="text-tinta">{margen != null ? porcentaje(margen) : '—'}</b></div>
                <div>Gastos: <b className="text-tinta">{total.gastos_cantidad}</b>{totalCmp && <span className="text-mudo"> (antes {totalCmp.gastos_cantidad})</span>}</div>
                <div>Días: <b className="text-tinta">{dias}</b></div>
              </div>
            </>
          )}
        </Panel>

        <Panel className="min-w-0" titulo={vista === 'dia' ? 'Detalle por día' : 'Detalle por mes'}>
          {balance.isLoading && <Vacio>Cargando…</Vacio>}
          {balance.data && filas.length === 0 && <Vacio>Sin movimientos en el período.</Vacio>}
          {filas.length > 0 && (
            <>
              <GraficoBarras filas={filas} vista={vista} />
              <Tabla>
                <thead>
                  <tr>
                    <th>{vista === 'dia' ? 'Día' : 'Mes'}</th>
                    <th className="text-right!">Ventas</th>
                    <th className="text-right!">Costo</th>
                    <th className="text-right!">Ganancia</th>
                    <th className="text-right!">Gastos</th>
                    <th className="text-right!">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.dia}>
                      <td className="whitespace-nowrap">
                        {vista === 'dia' ? fecha(f.dia) : nombreMes(f.dia)}
                        <small className="block text-mudo">{f.ventas_cantidad} {f.ventas_cantidad === 1 ? 'venta' : 'ventas'}</small>
                      </td>
                      <td className="text-right font-semibold">{pesos(f.ventas)}</td>
                      <td className="text-right">{pesos(f.costo)}</td>
                      <td className="text-right">{pesos(f.ganancia_bruta)}</td>
                      <td className="text-right">{pesos(f.gastos)}</td>
                      <td className={`text-right font-semibold ${f.resultado < 0 ? 'text-mal' : 'text-ok'}`}>{pesos(f.resultado)}</td>
                    </tr>
                  ))}
                </tbody>
              </Tabla>
            </>
          )}
        </Panel>
      </div>

      {rangoValido && <Comisiones desde={desde} hasta={hasta} />}
    </>
  )
}

function GraficoBarras({ filas, vista }: { filas: Array<{ dia: string; ventas: number; resultado: number }>; vista: Vista }) {
  const max = Math.max(1, ...filas.map((f) => f.ventas))
  const visibles = filas.slice(-62)
  return (
    <div className="mb-3">
      <div className="flex h-[120px] items-end gap-[3px]">
        {visibles.map((f) => (
          <div
            key={f.dia}
            className={`min-h-[2px] flex-1 rounded-t-[3px] ${f.resultado < 0 ? 'bg-mal/70' : 'bg-azul'}`}
            style={{ height: `${(f.ventas / max) * 100}%` }}
            title={`${vista === 'dia' ? fecha(f.dia) : nombreMes(f.dia)} · ventas ${pesos(f.ventas)} · resultado ${pesos(f.resultado)}`}
          />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-mudo">
        <span>{vista === 'dia' ? fecha(visibles[0].dia) : nombreMes(visibles[0].dia)}</span>
        <span>{vista === 'dia' ? fecha(visibles[visibles.length - 1].dia) : nombreMes(visibles[visibles.length - 1].dia)}</span>
      </div>
    </div>
  )
}

const CONCEPTOS: Array<{ clave: keyof Omit<BalanceFila, 'dia' | 'ventas_cantidad' | 'gastos_cantidad'>; nombre: string; subirEsBueno: boolean; destacado?: boolean }> = [
  { clave: 'ventas', nombre: 'Ventas', subirEsBueno: true },
  { clave: 'costo', nombre: 'Costo de lo vendido', subirEsBueno: false },
  { clave: 'ganancia_bruta', nombre: 'Ganancia bruta', subirEsBueno: true, destacado: true },
  { clave: 'gastos', nombre: 'Gastos', subirEsBueno: false },
  { clave: 'resultado', nombre: 'Resultado', subirEsBueno: true, destacado: true },
]

/** Debajo de cada importe: cuánto era en el período comparado y la variación. */
function Diferencia({ ahora, antes, subirEsBueno }: { ahora: number; antes: number; subirEsBueno: boolean }) {
  const v = variacion(ahora, antes)
  const color = ahora === antes ? 'text-mudo' : (ahora > antes) === subirEsBueno ? 'text-ok' : 'text-mal'
  return (
    <small className="block font-normal text-tinta-3">
      antes {pesos(antes)}{' '}
      <span className={color}>{v == null ? (ahora === 0 ? '' : '· nuevo') : `· ${v > 0 ? '+' : ''}${porcentaje(v)}`}</span>
    </small>
  )
}

function hojasBalance(p: {
  sucursal: string
  porSucursal: ReturnType<typeof useBalancePorSucursal>
  desde: string
  hasta: string
  total: Totales
  cmp: { desde: string; hasta: string; total: Totales } | null
  filas: BalanceFila[]
  vista: Vista
}): HojaExcel<any>[] {
  const periodo = `Del ${fecha(p.desde)} al ${fecha(p.hasta)}`
  const margen = (t: Totales) => (t.ventas > 0 ? (t.ganancia_bruta / t.ventas) * 100 : null)
  type Renglon = { nombre: string; ahora: number | null; antes: number | null; tipo: 'pesos' | 'numero' | 'porcentaje' }
  const renglones: Renglon[] = [
    ...CONCEPTOS.map((c) => ({ nombre: c.nombre, ahora: p.total[c.clave], antes: p.cmp ? p.cmp.total[c.clave] : null, tipo: 'pesos' as const })),
    { nombre: 'Margen bruto %', ahora: margen(p.total), antes: p.cmp ? margen(p.cmp.total) : null, tipo: 'porcentaje' },
    { nombre: 'Cantidad de ventas', ahora: p.total.ventas_cantidad, antes: p.cmp ? p.cmp.total.ventas_cantidad : null, tipo: 'numero' },
    { nombre: 'Cantidad de gastos', ahora: p.total.gastos_cantidad, antes: p.cmp ? p.cmp.total.gastos_cantidad : null, tipo: 'numero' },
  ]
  const resumen: HojaExcel<Renglon> = {
    nombre: 'Balance',
    titulo: [`El Apache Bebidas · Balance · ${p.sucursal}`, periodo, ...(p.cmp ? [`Comparado con el ${fecha(p.cmp.desde)} al ${fecha(p.cmp.hasta)}`] : [])],
    filas: renglones,
    columnas: [
      { titulo: 'Concepto', valor: (r) => r.nombre, ancho: 22 },
      { titulo: 'Período', valor: (r) => (r.ahora == null ? null : r.ahora), tipoFila: (r) => r.tipo, ancho: 16 },
      ...(p.cmp
        ? ([
            { titulo: 'Comparado', valor: (r) => (r.antes == null ? null : r.antes), tipoFila: (r) => r.tipo, ancho: 16 },
            { titulo: 'Diferencia', valor: (r) => (r.ahora == null || r.antes == null ? null : r.ahora - r.antes), tipoFila: (r) => r.tipo, ancho: 14 },
            { titulo: 'Variación %', valor: (r) => (r.ahora == null || r.antes == null || r.tipo === 'porcentaje' ? null : variacion(r.ahora, r.antes)), tipo: 'porcentaje', ancho: 12 },
          ] as HojaExcel<Renglon>['columnas'])
        : []),
    ],
  }
  const detalle: HojaExcel<BalanceFila> = {
    nombre: p.vista === 'dia' ? 'Por día' : 'Por mes',
    titulo: [`El Apache Bebidas · Balance ${p.vista === 'dia' ? 'por día' : 'por mes'} · ${p.sucursal}`, periodo],
    filas: p.filas,
    columnas: [
      p.vista === 'dia' ? { titulo: 'Día', valor: (f) => f.dia, tipo: 'fecha', ancho: 12 } : { titulo: 'Mes', valor: (f) => nombreMes(f.dia), ancho: 16 },
      { titulo: 'Ventas (cantidad)', valor: (f) => f.ventas_cantidad, tipo: 'numero', ancho: 10 },
      { titulo: 'Ventas', valor: (f) => f.ventas, tipo: 'pesos', ancho: 14 },
      { titulo: 'Costo', valor: (f) => f.costo, tipo: 'pesos', ancho: 14 },
      { titulo: 'Ganancia bruta', valor: (f) => f.ganancia_bruta, tipo: 'pesos', ancho: 14 },
      { titulo: 'Gastos', valor: (f) => f.gastos, tipo: 'pesos', ancho: 14 },
      { titulo: 'Resultado', valor: (f) => f.resultado, tipo: 'pesos', ancho: 14 },
    ],
  }
  if (!p.porSucursal) return [resumen, detalle]
  type Concepto = (typeof CONCEPTOS)[number]
  const comparacion: HojaExcel<Concepto> = {
    nombre: 'Por sucursal',
    titulo: ['El Apache Bebidas · Balance por sucursal', periodo],
    filas: CONCEPTOS,
    columnas: [
      { titulo: 'Concepto', valor: (c) => c.nombre, ancho: 22 },
      ...p.porSucursal.map((s): HojaExcel<Concepto>['columnas'][number] => ({ titulo: s.nombre, valor: (c) => s.total[c.clave], tipo: 'pesos', ancho: 16 })),
      { titulo: 'Total', valor: (c) => p.total[c.clave], tipo: 'pesos', ancho: 16 },
    ],
  }
  return [resumen, comparacion, detalle]
}
