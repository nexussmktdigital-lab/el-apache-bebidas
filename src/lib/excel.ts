import type { WorkBook, WorkSheet } from 'xlsx'

// Exportación de listados e informes a Excel (.xlsx), armada en el navegador.
// Los importes van como números con formato de pesos, así se pueden sumar en Excel.
// Solo se exporta lo que la pantalla ya recibió del servidor: quien no ve costos no los exporta.

export type TipoColumna = 'texto' | 'pesos' | 'numero' | 'porcentaje' | 'fecha'
export type Valor = string | number | null | undefined

export interface Columna<T> {
  titulo: string
  valor: (fila: T) => Valor
  tipo?: TipoColumna
  /** Para columnas que mezclan importes y porcentajes: el formato de cada fila. */
  tipoFila?: (fila: T) => TipoColumna
  ancho?: number
}

export interface HojaExcel<T = never> {
  nombre: string
  /** Líneas de título arriba de la tabla (nombre del listado, período, etc.). */
  titulo?: string[]
  columnas: Columna<T>[]
  filas: T[]
}

const FORMATO: Record<Exclude<TipoColumna, 'texto'>, string> = {
  pesos: '"$" #,##0;-"$" #,##0',
  numero: '#,##0',
  porcentaje: '0.0" %"',
  fecha: 'dd/mm/yyyy',
}

/** 'AAAA-MM-DD' → número de serie de Excel (días desde 1899-12-30), sin problemas de zona horaria. */
export function serieExcel(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return null
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86_400_000)
}

/** Arma la hoja: títulos, una fila en blanco, encabezados y datos con su formato. */
export function armarHoja<T>(XLSX: typeof import('xlsx'), hoja: HojaExcel<T>): WorkSheet {
  const titulo = hoja.titulo ?? []
  const inicio = titulo.length ? titulo.length + 1 : 0
  const aoa: Valor[][] = [...titulo.map((t) => [t]), ...(titulo.length ? [[]] : []), hoja.columnas.map((c) => c.titulo)]
  for (const f of hoja.filas) {
    aoa.push(
      hoja.columnas.map((c) => {
        const v = c.valor(f)
        if (v == null || v === '') return null
        if ((c.tipoFila?.(f) ?? c.tipo) === 'fecha') return typeof v === 'string' ? (serieExcel(v) ?? v) : v
        return v
      }),
    )
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  hoja.columnas.forEach((c, j) => {
    hoja.filas.forEach((f, i) => {
      const tipo = c.tipoFila?.(f) ?? c.tipo
      const celda = ws[XLSX.utils.encode_cell({ r: inicio + 1 + i, c: j })]
      if (tipo && tipo !== 'texto' && celda && celda.t === 'n') celda.z = FORMATO[tipo]
    })
  })
  ws['!cols'] = hoja.columnas.map((c) => ({ wch: c.ancho ?? Math.max(10, c.titulo.length + 2) }))
  if (hoja.filas.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ r: inicio, c: 0 }, { r: inicio + hoja.filas.length, c: hoja.columnas.length - 1 }) }
  return ws
}

export function armarLibro(XLSX: typeof import('xlsx'), hojas: HojaExcel<any>[]): WorkBook {
  const libro = XLSX.utils.book_new()
  for (const h of hojas) XLSX.utils.book_append_sheet(libro, armarHoja(XLSX, h), h.nombre.slice(0, 31))
  return libro
}

/** Descarga el archivo. La librería se carga recién al exportar, para no hacer más pesada la app. */
export async function descargarExcel(archivo: string, hojas: HojaExcel<any>[]): Promise<void> {
  const XLSX = await import('xlsx')
  XLSX.writeFile(armarLibro(XLSX, hojas), archivo.endsWith('.xlsx') ? archivo : `${archivo}.xlsx`, { compression: true })
}

/** "apache-ventas-2026-12-14" */
export function nombreArchivo(listado: string, ...partes: string[]): string {
  return ['apache', listado, ...partes].join('-')
}
