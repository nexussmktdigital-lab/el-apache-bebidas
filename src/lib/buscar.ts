// Búsqueda por tipeo: sin mayúsculas ni tildes, y cada palabra puede estar en cualquier parte.
// "speed 473" encuentra "SPEED 12X473ML"; "coca zero" encuentra "COCA COLA ZERO 2,25 L".

export function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
}

export function coincide(texto: string, consulta: string): boolean {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return true
  const t = normalizar(texto)
  return palabras.every((p) => t.includes(p))
}
