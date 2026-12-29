import { useState } from 'react'
import { useSucursal } from '@/app/Sucursal'
import { Aviso, Panel, Tabla, Vacio } from '@/componentes/ui'
import { BotonExcel } from '@/componentes/BotonExcel'
import { useAvisar } from '@/componentes/Toast'
import { fecha, pesos } from '@/lib/formato'
import { nombreArchivo, type HojaExcel } from '@/lib/excel'
import { NOMBRE_ROL } from '@/lib/permisos'
import { mensajeError } from '@/modulos/productos/api'
import type { ComisionFila } from '@/tipos/supabase'
import { leerPorcentaje, textoPorcentaje, totalComisiones, useComisiones, useGuardarComision } from './api'

/**
 * Comisiones del período: a cada empleado, su porcentaje sobre el resultado de su sucursal.
 * El porcentaje se escribe acá mismo. Esta parte la recibe solo el superusuario.
 */
export function Comisiones({ desde, hasta }: { desde: string; hasta: string }) {
  const sucursal = useSucursal()
  const consulta = useComisiones(desde, hasta)
  const filas = (consulta.data ?? []).filter((f) => sucursal.id === null || f.sucursal_id === sucursal.id)
  const conComision = filas.filter((f) => f.porcentaje != null)
  const total = totalComisiones(filas)
  const periodo = `${fecha(desde)} al ${fecha(hasta)}`

  return (
    <Panel
      titulo={`Comisiones · ${periodo}`}
      extra={
        <BotonExcel
          archivo={nombreArchivo('comisiones', `${desde}-al-${hasta}`)}
          disabled={conComision.length === 0}
          hojas={() => [hojaComisiones(conComision, sucursal.nombre, periodo)]}
        />
      }
    >
      <p className="mb-2.5 text-[13px] text-tinta-2">
        Escribí el porcentaje de cada empleado; puede ser distinto para cada uno. Se calcula sobre el <b>resultado de su sucursal</b> en el período: ventas menos costo de lo
        vendido y menos gastos. Si la sucursal dio pérdida, no hay comisión. Esto lo ves solo vos.
      </p>
      {consulta.isLoading && <Vacio>Cargando…</Vacio>}
      {consulta.isError && <Aviso tono="mal">No se pudieron cargar las comisiones. Revisá internet y probá de nuevo.</Aviso>}
      {consulta.data && filas.length === 0 && <Vacio>No hay empleados en esta sucursal.</Vacio>}
      {filas.length > 0 && (
        <Tabla>
          <thead>
            <tr>
              <th>Empleado</th>
              <th className="hidden md:table-cell">Sucursal</th>
              <th className="hidden text-right! md:table-cell">Resultado de la sucursal</th>
              <th className="text-right!">Porcentaje</th>
              <th className="text-right!">Comisión</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              // Con el porcentaje en la clave, el casillero toma el valor guardado cuando cambia.
              <FilaComision key={`${f.usuario_id}:${f.porcentaje ?? ''}`} fila={f} />
            ))}
            <tr>
              <td className="font-semibold">Total de comisiones</td>
              <td className="hidden md:table-cell" />
              <td className="hidden md:table-cell" />
              <td />
              <td className="text-right font-semibold whitespace-nowrap">{pesos(total)}</td>
            </tr>
          </tbody>
        </Tabla>
      )}
    </Panel>
  )
}

function FilaComision({ fila }: { fila: ComisionFila }) {
  const avisar = useAvisar()
  const guardar = useGuardarComision()
  const guardado = textoPorcentaje(fila.porcentaje)
  const [texto, setTexto] = useState(guardado)
  const [error, setError] = useState<string | null>(null)

  function confirmar() {
    const leido = leerPorcentaje(texto)
    if (leido.error) {
      setError(leido.error)
      return
    }
    setError(null)
    if (leido.valor === fila.porcentaje) {
      setTexto(guardado)
      return
    }
    guardar.mutate(
      { usuario_id: fila.usuario_id, porcentaje: leido.valor },
      {
        onSuccess: () => avisar(leido.valor == null ? `${fila.nombre} queda sin comisión` : `${fila.nombre}: ${textoPorcentaje(leido.valor)} % de comisión`, 'ok'),
        onError: (e) => setError(mensajeError(e)),
      },
    )
  }

  return (
    <tr>
      <td>
        {fila.nombre}
        <small className="block text-mudo">
          {NOMBRE_ROL[fila.rol]}
          {!fila.activo && ' · inactivo'}
        </small>
        {/* En el celular la sucursal y su resultado van acá, para que el porcentaje y la comisión entren en la pantalla. */}
        <small className="block text-tinta-2 md:hidden">
          {fila.sucursal} · resultado <span className={`whitespace-nowrap ${fila.resultado < 0 ? 'text-mal' : ''}`}>{pesos(fila.resultado)}</span>
        </small>
      </td>
      <td className="hidden whitespace-nowrap text-tinta-2 md:table-cell">{fila.sucursal}</td>
      <td className={`hidden text-right whitespace-nowrap md:table-cell ${fila.resultado < 0 ? 'text-mal' : ''}`}>{pesos(fila.resultado)}</td>
      <td className="text-right">
        <span className="inline-flex items-baseline gap-1">
          <input
            inputMode="decimal"
            aria-label={`Porcentaje de comisión de ${fila.nombre}`}
            aria-invalid={error != null}
            value={texto}
            placeholder="0"
            disabled={guardar.isPending}
            onChange={(e) => { setTexto(e.target.value); setError(null) }}
            onBlur={confirmar}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
            onFocus={(e) => e.currentTarget.select()}
            className={`w-[7ch] min-w-0 rounded-md border bg-white px-2 py-1 text-right text-base font-semibold focus:outline-none ${error ? 'border-mal' : 'border-borde focus:border-azul'}`}
          />
          %
        </span>
        {error && <small role="alert" className="block max-w-[26ch] text-right whitespace-normal text-mal md:ml-auto">{error}</small>}
      </td>
      <td className="text-right font-semibold whitespace-nowrap">{fila.porcentaje == null ? <span className="font-normal text-mudo">—</span> : pesos(fila.comision)}</td>
    </tr>
  )
}

function hojaComisiones(filas: ComisionFila[], sucursal: string, periodo: string): HojaExcel<ComisionFila> {
  return {
    nombre: 'Comisiones',
    titulo: [`El Apache Bebidas · Comisiones · ${sucursal}`, `Del ${periodo}`, 'Porcentaje de cada empleado sobre el resultado de su sucursal (ventas menos costo y gastos).'],
    filas,
    columnas: [
      { titulo: 'Empleado', valor: (f) => f.nombre, ancho: 24 },
      { titulo: 'Rol', valor: (f) => NOMBRE_ROL[f.rol], ancho: 22 },
      { titulo: 'Sucursal', valor: (f) => f.sucursal, ancho: 16 },
      { titulo: 'Resultado de la sucursal', valor: (f) => f.resultado, tipo: 'pesos', ancho: 22 },
      { titulo: 'Porcentaje', valor: (f) => `${textoPorcentaje(f.porcentaje)} %`, ancho: 12 },
      { titulo: 'Comisión', valor: (f) => f.comision, tipo: 'pesos', ancho: 16 },
    ],
  }
}
