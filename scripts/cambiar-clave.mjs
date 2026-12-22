// Le pone una clave nueva a un usuario que ya existe y le cierra todas las sesiones abiertas.
// Uso:  node scripts/cambiar-clave.mjs <project-ref> <nombre del usuario> [salida.txt]
//
// El nombre es el que figura en la pantalla Usuarios (por ejemplo LORENZO); no importan las mayúsculas.
// Si existe scripts/palabras-clave.local.json (una lista de palabras, ignorada por git), la clave nueva
// es fácil de recordar y de dictar: dos palabras de esa lista y un número. Si no existe, es de 14
// caracteres al azar. Se escribe en el archivo de salida (por defecto supabase/usuarios-produccion.local.txt, ignorado
// por git) y NUNCA en la consola.
//
// La clave service_role se obtiene de la CLI de Supabase (hay que estar logueado) y se usa
// solo en memoria durante la ejecución.

import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes, randomInt } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const [ref, nombre, salida = 'supabase/usuarios-produccion.local.txt'] = process.argv.slice(2)
const ARCHIVO_PALABRAS = 'scripts/palabras-clave.local.json'
if (!ref || !nombre) {
  console.error('Uso: node scripts/cambiar-clave.mjs <project-ref> <nombre del usuario> [salida.txt]')
  process.exit(1)
}

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const claves = JSON.parse(
  execFileSync(npx, ['supabase', 'projects', 'api-keys', '--project-ref', ref, '-o', 'json'], { encoding: 'utf8', shell: process.platform === 'win32' }),
)
const servicio = claves.find((k) => k.name === 'service_role')?.api_key
const publica = claves.find((k) => k.name === 'anon')?.api_key
if (!servicio || !publica) {
  console.error('No se pudieron obtener las claves del proyecto. ¿Hiciste `npx supabase login`?')
  process.exit(1)
}

const url = `https://${ref}.supabase.co`
const sinSesion = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, servicio, sinSesion)

const { data: perfiles, error: errorPerfiles } = await admin.from('perfiles').select('id, nombre, rol').ilike('nombre', nombre.trim())
if (errorPerfiles) {
  console.error(`No se pudieron leer los usuarios: ${errorPerfiles.message}`)
  process.exit(1)
}
if (perfiles.length !== 1) {
  console.error(perfiles.length === 0 ? `No hay ningún usuario llamado "${nombre}".` : `Hay ${perfiles.length} usuarios llamados "${nombre}": escribí el nombre completo.`)
  process.exit(1)
}
const perfil = perfiles[0]

function claveAzar() {
  // 14 caracteres legibles, sin ambiguos (0/O, 1/l).
  const alfabeto = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
  return Array.from(randomBytes(14), (b) => alfabeto[b % alfabeto.length]).join('')
}

function claveFacil(palabras) {
  const a = palabras[randomInt(palabras.length)]
  let b = palabras[randomInt(palabras.length)]
  while (b === a) b = palabras[randomInt(palabras.length)]
  return `${a}-${b}-${randomInt(10, 100)}`
}

// La lista de palabras no está en el repositorio, que es público: quien la conociera podría probar todas las claves.
const palabras = existsSync(ARCHIVO_PALABRAS) ? JSON.parse(readFileSync(ARCHIVO_PALABRAS, 'utf8')) : null
if (palabras && (!Array.isArray(palabras) || palabras.length < 40)) {
  console.error(`${ARCHIVO_PALABRAS} tiene que ser una lista de 40 palabras o más.`)
  process.exit(1)
}
const clave = palabras ? claveFacil(palabras) : claveAzar()
const { data: cambio, error: errorCambio } = await admin.auth.admin.updateUserById(perfil.id, { password: clave })
if (errorCambio) {
  console.error(`✗ No se pudo cambiar la clave de ${perfil.nombre}: ${errorCambio.message}`)
  process.exit(1)
}

if (!existsSync(salida)) writeFileSync(salida, `# Usuarios de ${ref}\n# Este archivo no se sube al repositorio.\n`)
appendFileSync(salida, `\n${perfil.nombre} (${perfil.rol}) · clave cambiada el ${new Date().toISOString()}\n  clave nueva: ${clave}\n`)
console.log(`✓ Clave de ${perfil.nombre} cambiada. Quedó guardada en ${salida}`)

// Entra con la clave nueva (así se comprueba que funciona) y cierra todas las sesiones del usuario.
const comoUsuario = createClient(url, publica, sinSesion)
const { error: errorEntrar } = await comoUsuario.auth.signInWithPassword({ email: cambio.user.email, password: clave })
if (errorEntrar) {
  console.error(`✗ La clave se cambió, pero no se pudo entrar con ella para cerrar las sesiones: ${errorEntrar.message}`)
  process.exit(1)
}
const { error: errorSalir } = await comoUsuario.auth.signOut({ scope: 'global' })
if (errorSalir) {
  console.error(`✗ La clave se cambió y funciona, pero no se pudieron cerrar las sesiones: ${errorSalir.message}`)
  process.exit(1)
}
console.log('✓ La clave nueva funciona y se cerraron todas las sesiones abiertas de ese usuario.')
console.log('  Los equipos que estaban adentro pueden seguir hasta una hora más; después piden la clave nueva.')
