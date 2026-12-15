import { Link } from 'react-router-dom'
import { usePerfil } from '@/app/AuthProvider'
import { Aviso } from '@/componentes/ui'
import { puede } from '@/lib/permisos'
import { useCajaAbierta } from './api'

/** Sin caja abierta se puede vender y cobrar igual: solo avisa. */
export function AvisoCajaCerrada() {
  const perfil = usePerfil()
  const caja = useCajaAbierta()
  if (!caja.isSuccess || caja.data) return null
  return (
    <Aviso tono="aviso">
      <b>La caja está cerrada.</b> Podés seguir, pero el efectivo no queda en ninguna caja.{' '}
      {puede(perfil.rol, 'manejar_caja') ? <Link to="/caja" className="font-semibold underline">Abrir la caja</Link> : 'Avisale a quien la abre.'}
    </Aviso>
  )
}
