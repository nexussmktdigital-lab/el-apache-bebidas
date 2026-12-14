import { useState } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { Boton } from './ui'
import { useAvisar } from './Toast'
import { descargarExcel, type HojaExcel } from '@/lib/excel'

/** Botón "Excel": arma las hojas en el momento del clic y descarga el archivo. */
export function BotonExcel({ archivo, hojas, chico = true, disabled }: { archivo: string; hojas: () => HojaExcel<any>[]; chico?: boolean; disabled?: boolean }) {
  const avisar = useAvisar()
  const [armando, setArmando] = useState(false)
  async function exportar() {
    setArmando(true)
    try {
      await descargarExcel(archivo, hojas())
    } catch {
      avisar('No se pudo armar el Excel. Probá de nuevo.', 'mal')
    } finally {
      setArmando(false)
    }
  }
  return (
    <Boton chico={chico} onClick={() => void exportar()} cargando={armando} disabled={disabled} title="Descargar en Excel">
      {!armando && <FileSpreadsheet size={chico ? 14 : 16} />} Excel
    </Boton>
  )
}
