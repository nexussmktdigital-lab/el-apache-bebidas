import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { usePerfil } from '@/app/AuthProvider'
import { useSucursal } from '@/app/Sucursal'
import { Panel, Tabla, Insignia, Selector, Boton, Vacio, Aviso } from '@/componentes/ui'
import { useAvisar } from '@/componentes/Toast'
import { DESCRIPCION_ROL, NOMBRE_ROL } from '@/lib/permisos'
import { fechaHora, pesos } from '@/lib/formato'
import { NOMBRE_FORMA_PAGO, type Auditoria, type FormaPago, type Perfil, type RolUsuario } from '@/tipos/supabase'
import { textoPagos } from '@/modulos/ventas/pago'
import { textoPorcentaje } from '@/modulos/informes/api'

const ROLES: RolUsuario[] = ['superusuario', 'administracion', 'ventas_caja', 'reparto']

export function Usuarios() {
  const yo = usePerfil()
  const qc = useQueryClient()
  const avisar = useAvisar()
  const { sucursales } = useSucursal()

  const perfiles = useQuery({
    queryKey: ['perfiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('perfiles').select('*').order('nombre')
      if (error) throw error
      return data as Perfil[]
    },
  })

  const movimientos = useQuery({
    queryKey: ['auditoria', 'ultimos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('v_auditoria').select('*').order('id', { ascending: false }).limit(30)
      if (error) throw error
      return data as Auditoria[]
    },
  })

  const cambiar = useMutation({
    mutationFn: async (p: { id: string; cambios: Partial<Pick<Perfil, 'rol' | 'activo' | 'sucursal_id'>> }) => {
      const { error } = await supabase.from('perfiles').update(p.cambios).eq('id', p.id)
      if (error) throw error
    },
    onSuccess: () => {
      avisar('Guardado', 'ok')
      void qc.invalidateQueries({ queryKey: ['perfiles'] })
      void qc.invalidateQueries({ queryKey: ['auditoria'] })
    },
    onError: () => avisar('No se pudo guardar. Probá de nuevo.', 'mal'),
  })

  const superusuariosActivos = (perfiles.data ?? []).filter((p) => p.rol === 'superusuario' && p.activo).length

  return (
    <>
      <p className="mb-4 text-tinta-2">Cada persona entra con su usuario y ve solo lo que le corresponde. Queda registrado quién hizo cada movimiento.</p>

      <Aviso>Los usuarios nuevos los da de alta NEXUSS. Desde acá podés cambiar el rol, la sucursal o desactivar un acceso.</Aviso>

      <Panel titulo="Usuarios">
        {perfiles.isLoading && <Vacio>Cargando…</Vacio>}
        {perfiles.error && <Vacio>No pudimos cargar los usuarios.</Vacio>}
        {perfiles.data && (
          <Tabla>
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Rol</th>
                <th>Sucursal</th>
                <th>Qué puede ver</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {perfiles.data.map((p) => {
                const soyYo = p.id === yo.id
                const ultimoSuper = p.rol === 'superusuario' && p.activo && superusuariosActivos <= 1
                return (
                  <tr key={p.id}>
                    <td>
                      <b>{p.nombre}</b>
                      {soyYo && <span className="ml-1.5 text-xs text-mudo">(vos)</span>}
                    </td>
                    <td>
                      <Selector
                        value={p.rol}
                        disabled={ultimoSuper || cambiar.isPending}
                        onChange={(e) => cambiar.mutate({ id: p.id, cambios: { rol: e.target.value as RolUsuario } })}
                        title={ultimoSuper ? 'Tiene que quedar al menos un superusuario activo' : undefined}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {NOMBRE_ROL[r]}
                          </option>
                        ))}
                      </Selector>
                    </td>
                    <td>
                      {p.rol === 'superusuario' ? (
                        'Todas'
                      ) : (
                        <Selector value={p.sucursal_id ?? ''} disabled={cambiar.isPending} onChange={(e) => cambiar.mutate({ id: p.id, cambios: { sucursal_id: e.target.value } })} aria-label={`Sucursal de ${p.nombre}`}>
                          {sucursales.map((s) => (
                            <option key={s.id} value={s.id}>{s.nombre}</option>
                          ))}
                        </Selector>
                      )}
                    </td>
                    <td className="max-w-[320px] text-tinta-2">{DESCRIPCION_ROL[p.rol]}</td>
                    <td>{p.activo ? <Insignia tono="ok">Activo</Insignia> : <Insignia tono="mal">Desactivado</Insignia>}</td>
                    <td className="text-right">
                      <Boton
                        chico
                        disabled={ultimoSuper || cambiar.isPending}
                        variante={p.activo ? 'secundario' : 'primario'}
                        onClick={() => {
                          if (p.activo && !window.confirm(`¿Desactivar el acceso de ${p.nombre}? Va a dejar de poder entrar.`)) return
                          cambiar.mutate({ id: p.id, cambios: { activo: !p.activo } })
                        }}
                      >
                        {p.activo ? 'Desactivar' : 'Reactivar'}
                      </Boton>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </Tabla>
        )}
      </Panel>

      <Panel titulo="Últimos movimientos">
        {movimientos.isLoading && <Vacio>Cargando…</Vacio>}
        {movimientos.data?.length === 0 && <Vacio>Todavía no hay movimientos registrados.</Vacio>}
        {movimientos.data?.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2.5 border-b border-[#F0F0F3] py-2 last:border-b-0">
            <div>
              <b>{m.usuario ?? 'Sistema'}</b> {describir(m, (id) => sucursales.find((s) => s.id === id)?.nombre ?? '', (id) => (perfiles.data ?? []).find((p) => p.id === id)?.nombre ?? 'un empleado')}
              <small className="block text-tinta-2">{fechaHora(m.fecha)}</small>
            </div>
          </div>
        ))}
      </Panel>
    </>
  )
}

const NOMBRE_TABLA: Record<string, string> = {
  perfiles: 'un usuario',
  ventas: 'una venta',
  configuracion: 'la configuración',
  categorias: 'una categoría',
  marcas: 'una marca',
  proveedores: 'un proveedor',
  cajas: 'la caja',
  sucursales: 'una sucursal',
}

type Registro = Record<string, unknown>

function describir(m: Auditoria, nombreSucursal: (id: unknown) => string, nombreUsuario: (id: unknown) => string): string {
  const tabla = m.tabla ?? ''
  const que = NOMBRE_TABLA[tabla] ?? tabla
  const antes = (m.antes ?? null) as Registro | null
  const despues = (m.despues ?? null) as Registro | null
  if (tabla === 'perfiles' && m.accion === 'update' && antes && despues) {
    const nombre = String(despues.nombre ?? '')
    if (antes.rol !== despues.rol) return `cambió el rol de ${nombre} a ${NOMBRE_ROL[despues.rol as RolUsuario] ?? String(despues.rol)}`
    if (antes.activo !== despues.activo) return despues.activo ? `reactivó a ${nombre}` : `desactivó a ${nombre}`
    if (antes.sucursal_id !== despues.sucursal_id) return `pasó a ${nombre} a la sucursal ${nombreSucursal(despues.sucursal_id)}`
    if (antes.nombre !== despues.nombre) return `cambió el nombre de ${String(antes.nombre)} a ${nombre}`
  }
  if (tabla === 'perfiles' && m.accion === 'insert') return `dio de alta a ${String(despues?.nombre ?? '')}`
  if (tabla === 'productos' && despues) {
    const nombre = String(despues.nombre ?? '')
    if (m.accion === 'insert') return `cargó el producto ${nombre}`
    if (antes && antes.activo !== despues.activo) return despues.activo ? `reactivó el producto ${nombre}` : `desactivó el producto ${nombre}`
    return `editó el producto ${nombre}`
  }
  // Precio o total puesto a mano al vender: queda dicho cuánto se cobró y de cuánto fue la diferencia.
  if (tabla === 'ventas' && m.accion === 'update' && antes && despues && !antes.precio_a_mano && despues.precio_a_mano) {
    const ajuste = Number(despues.ajuste ?? 0)
    const diferencia = ajuste === 0 ? '' : `, con ${ajuste < 0 ? 'un descuento' : 'un recargo'} de ${pesos(Math.abs(ajuste))}`
    return `puso el precio a mano en la venta N.º ${String(despues.numero ?? '')}: cobró ${pesos(Number(despues.total ?? 0))}${diferencia}`
  }
  // Venta que salió con el pago a definir: queda dicho quién cargó cómo pagó.
  if (tabla === 'ventas' && m.accion === 'update' && antes && despues && antes.forma_pago === 'a_definir' && despues.forma_pago !== 'a_definir') {
    const total = Number(despues.total ?? 0)
    // En un pago combinado se dice cuánto fue con cada medio.
    if (despues.forma_pago === 'combinado') {
      const partes = textoPagos({ efectivo: Number(despues.pago_efectivo ?? 0), transferencia: Number(despues.pago_transferencia ?? 0), cuenta_corriente: Number(despues.pago_cuenta_corriente ?? 0) })
      return `cargó el pago de la venta N.º ${String(despues.numero ?? '')}: ${partes.toLowerCase() || 'combinado'}`
    }
    return `cargó el pago de la venta N.º ${String(despues.numero ?? '')}: ${(NOMBRE_FORMA_PAGO[despues.forma_pago as FormaPago] ?? '').toLowerCase()}, ${pesos(total)}`
  }
  if (tabla === 'comisiones') {
    const quien = nombreUsuario(despues?.id ?? antes?.id)
    const pct = (r: Registro | null) => `${textoPorcentaje(Number(r?.porcentaje ?? 0))} %`
    if (m.accion === 'delete') return `le sacó la comisión a ${quien}`
    return m.accion === 'insert' ? `puso la comisión de ${quien} en ${pct(despues)}` : `cambió la comisión de ${quien} de ${pct(antes)} a ${pct(despues)}`
  }
  if (tabla === 'cajas') {
    const retiro = Number(despues?.efectivo_retirado ?? 0)
    return `${m.accion === 'insert' ? 'abrió' : 'cerró'} la caja ${nombreSucursal(despues?.sucursal_id)}`.trim() + (m.accion !== 'insert' && retiro > 0 ? ` y retiró ${pesos(retiro)}` : '')
  }
  const verbo = m.accion === 'insert' ? 'creó' : m.accion === 'update' ? 'modificó' : 'eliminó'
  return `${verbo} ${que}`
}
