import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell } from 'lucide-react'
import { usePerfil } from '@/app/AuthProvider'
import { Modal } from '@/componentes/Modal'
import { Boton, Insignia, Vacio } from '@/componentes/ui'
import { hoyISO, pesos } from '@/lib/formato'
import { useClientes } from './api'
import { cuentasConAviso, claveAvisoDelDia } from './avisos'
import { BotonWhatsApp, EstadoCuentaInsignia } from './Clientes'

/**
 * Campana del encabezado con las cuentas vencidas o por vencer. La primera vez
 * que cada persona entra en el día, si hay alguna, la lista se abre sola.
 */
export function AvisosCuentas() {
  const perfil = usePerfil()
  const clientes = useClientes()
  const [abierto, setAbierto] = useState(false)
  const cuentas = cuentasConAviso(clientes.data ?? [])
  const vencidas = cuentas.filter((c) => c.estado === 'vencida').length

  useEffect(() => {
    if (!clientes.data || cuentas.length === 0) return
    const clave = claveAvisoDelDia(perfil.id)
    const hoy = hoyISO()
    try {
      if (localStorage.getItem(clave) === hoy) return
      localStorage.setItem(clave, hoy)
    } catch {
      return // sin almacenamiento (modo privado): no se abre solo, queda la campana
    }
    setAbierto(true)
  }, [clientes.data, cuentas.length, perfil.id])

  const resumen = [vencidas && `${vencidas} ${vencidas === 1 ? 'vencida' : 'vencidas'}`, cuentas.length - vencidas && `${cuentas.length - vencidas} por vencer`].filter(Boolean).join(' y ')

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="relative rounded-lg p-2 text-tinta-2 hover:bg-fondo"
        aria-label={cuentas.length ? `Avisos: ${cuentas.length} cuentas para cobrar` : 'Avisos'}
        title={cuentas.length ? `Cuentas: ${resumen}` : 'Sin avisos'}
      >
        <Bell size={21} />
        {cuentas.length > 0 && (
          <span className={`absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-bold text-white ${vencidas ? 'bg-mal' : 'bg-aviso'}`}>
            {cuentas.length > 99 ? '99+' : cuentas.length}
          </span>
        )}
      </button>
      {abierto && (
        <Modal
          titulo="Avisos de cuentas corrientes"
          onCerrar={() => setAbierto(false)}
          pie={
            <>
              <Link to="/clientes" onClick={() => setAbierto(false)}>
                <Boton>Ir a Cuentas corrientes</Boton>
              </Link>
              <Boton variante="primario" onClick={() => setAbierto(false)}>Listo</Boton>
            </>
          }
        >
          {cuentas.length === 0 ? (
            <Vacio>No hay cuentas vencidas ni por vencer.</Vacio>
          ) : (
            <>
              <p className="mb-2 text-sm text-tinta-2">
                Hay <b className="text-tinta">{resumen}</b>, por {pesos(cuentas.reduce((s, c) => s + c.saldo, 0))}. Con WhatsApp se le manda el aviso al cliente.
              </p>
              {cuentas.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2.5 border-b border-[#F0F0F3] py-2 last:border-b-0">
                  <div className="min-w-0">
                    <b className="block truncate">{c.nombre}</b>
                    <small className="text-tinta-2">
                      {pesos(c.saldo)} · <EstadoCuentaInsignia c={c} />
                      {!c.activo && <> · <Insignia tono="neutro">Desactivado</Insignia></>}
                    </small>
                  </div>
                  <BotonWhatsApp c={c} />
                </div>
              ))}
              <p className="mt-3 text-xs text-mudo">Esta lista se abre sola la primera vez que entrás cada día. Después queda en la campana de arriba.</p>
            </>
          )}
        </Modal>
      )}
    </>
  )
}
