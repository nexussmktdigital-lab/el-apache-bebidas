import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { usePerfil } from '@/app/AuthProvider'
import { useSucursal } from '@/app/Sucursal'
import { Aviso, Boton, Insignia, Panel, Tabla } from '@/componentes/ui'
import { fechaHora, pesos } from '@/lib/formato'
import { puede } from '@/lib/permisos'
import type { VentaVista } from '@/tipos/supabase'
import { useClientes } from '@/modulos/clientes/api'
import { usePagosADefinir } from './api'
import { CargarPagoVenta } from './CargarPagoVenta'
import { textoADefinir } from './pago'

const sumar = (ventas: VentaVista[]) => ventas.reduce((s, v) => s + v.total, 0)

/** Las ventas que salieron sin saber cómo paga el cliente, de cualquier día, para cargarles el pago. No se muestra si no hay ninguna. */
export function PagosADefinir() {
  const perfil = usePerfil()
  const sucursal = useSucursal()
  const clientes = useClientes()
  const pendientes = usePagosADefinir()
  const [cargando, setCargando] = useState<VentaVista | null>(null)
  const clientesActivos = useMemo(() => (clientes.data ?? []).filter((c) => c.activo), [clientes.data])
  const lista = pendientes.data ?? []
  if (lista.length === 0) return null
  const maneja = puede(perfil.rol, 'manejar_caja')
  const todas = sucursal.id === null

  return (
    <Panel titulo={<>Pagos a definir <Insignia tono="aviso">{lista.length}</Insignia> <span className="text-[13px] font-normal text-mudo">{pesos(sumar(lista))}</span></>}>
      <p className="mb-2.5 text-[13px] text-tinta-2">
        Ventas que salieron sin saber cómo paga el cliente. Todavía no están en la caja ni en ninguna cuenta corriente.{' '}
        {maneja ? 'Cuando vuelva el reparto, cargá cómo pagó cada una.' : 'El pago lo carga quien maneja la caja.'}
      </p>
      <Tabla>
        <thead>
          <tr>
            <th>Fecha</th>
            {todas && <th>Sucursal</th>}
            <th>Cliente</th>
            <th>Detalle</th>
            <th className="text-right!">Total</th>
            <th>Quién</th>
            {maneja && <th className="hidden sm:table-cell"></th>}
          </tr>
        </thead>
        <tbody>
          {lista.map((v) => (
            <tr key={v.id}>
              <td className="whitespace-nowrap">
                {fechaHora(v.fecha)}
                <small className="block text-mudo">N.º {v.numero}</small>
                {/* En el celular la tabla se desplaza de costado: el botón va acá para que quede a la vista. */}
                {maneja && <span className="mt-1 block sm:hidden"><Boton chico variante="primario" onClick={() => setCargando(v)}>Cargar pago</Boton></span>}
              </td>
              {todas && <td className="whitespace-nowrap">{v.sucursal}</td>}
              <td>{v.cliente ?? <Insignia tono="neutro">Sin cliente</Insignia>}</td>
              <td className="max-w-[300px] truncate text-tinta-2">{v.detalle}</td>
              <td className="text-right font-semibold whitespace-nowrap">{pesos(v.total)}</td>
              <td className="whitespace-nowrap text-tinta-2">{v.usuario ?? '—'}</td>
              {maneja && <td className="hidden text-right sm:table-cell"><Boton chico variante="primario" onClick={() => setCargando(v)}>Cargar pago</Boton></td>}
            </tr>
          ))}
        </tbody>
      </Tabla>
      {cargando && <CargarPagoVenta venta={cargando} clientes={clientesActivos} onCerrar={() => setCargando(null)} />}
    </Panel>
  )
}

/** Aviso corto para la caja: esa plata todavía no está en ninguna caja. */
export function AvisoPagosADefinir({ conEnlace = true }: { conEnlace?: boolean }) {
  const pendientes = usePagosADefinir()
  const lista = pendientes.data ?? []
  if (lista.length === 0) return null
  return (
    <Aviso tono="aviso">
      <b>Hay {textoADefinir(lista.length)}</b> por {pesos(sumar(lista))}. No están en esta caja: entran cuando se les carga el pago.{' '}
      {conEnlace && <Link to="/ventas" className="font-semibold underline">Cargar los pagos</Link>}
    </Aviso>
  )
}
