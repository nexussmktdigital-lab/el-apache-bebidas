# Copias de seguridad

Todos los días a las 3:00 (hora de Argentina), GitHub hace una copia completa de la base con el workflow `.github/workflows/copia-diaria.yml`.

La copia incluye:

- **Roles:** los permisos de la base.
- **Estructura:** las tablas, funciones y reglas de quién ve qué.
- **Datos:** todas las tablas y los usuarios del sistema, con las contraseñas cifradas como las guarda Supabase.

Se comprime y se cifra con una frase de paso antes de subirla. Cada copia queda 90 días en GitHub, en Actions > Copia de seguridad diaria > el run del día > Artifacts.

El repositorio es público, así que cualquiera puede bajar los archivos de las copias, pero nadie puede abrirlos sin la frase. En el registro del run solo aparecen tamaños de archivo, nunca datos.

## Puesta en marcha (una sola vez)

### 1. Cadena de conexión de Supabase

1. En Supabase, entrar al proyecto y tocar **Connect**.
2. Copiar la cadena de **Session pooler**. Tiene que ser esa: la de conexión directa no funciona desde GitHub, porque solo usa IPv6.
3. La cadena tiene esta forma:

   ```
   postgresql://postgres.pkkasaypdkjwmsaylido:[YOUR-PASSWORD]@aws-0-<región>.pooler.supabase.com:5432/postgres
   ```

   En `[YOUR-PASSWORD]` va la contraseña de la base. No es la de ningún usuario del sistema.

Si no tenés la contraseña de la base, se cambia en Project Settings > Database > Reset database password:

- Usá solo letras y números, así la cadena no se rompe.
- La aplicación no usa esa contraseña, así que no se corta nada.
- La próxima vez que corras `npm run db:push` te va a pedir la nueva.

### 2. Secretos en GitHub

En el repositorio, entrar a Settings > Secrets and variables > Actions > **New repository secret** y crear dos secretos:

| Nombre | Valor |
|---|---|
| `SUPABASE_DB_URL` | La cadena del paso 1, con la contraseña puesta. |
| `COPIA_FRASE_CLAVE` | Una frase larga inventada (por ejemplo, cinco palabras sueltas). |

**Guardá la frase en el gestor de contraseñas.** Sin ella, las copias no se pueden abrir y nadie la puede recuperar.

### 3. Primera copia a mano

1. Entrar a Actions > **Copia de seguridad diaria** > **Run workflow**.
2. En uno o dos minutos el run tiene que quedar en verde, con un artefacto `apache-AAAA-MM-DD-HHMM`.
3. Bajar el artefacto y probar abrirlo, como se explica más abajo.

Si un run falla, GitHub le manda un email a quien hizo el último cambio en el workflow.

## Abrir una copia

1. Bajar el artefacto desde el run. Viene en un `.zip` que adentro tiene `apache-....tar.gz.gpg`.
2. En Git Bash, en la carpeta donde quedó el archivo, correr:

   ```bash
   mkdir copia && gpg -d apache-AAAA-MM-DD-HHMM.tar.gz.gpg | tar -xzf - -C copia
   ```

   `gpg` pide la frase.
3. Quedan tres archivos: `roles.sql`, `schema.sql` y `data.sql`. Son texto y se pueden abrir con cualquier editor.

## Restaurar

Se restaura siempre en un proyecto de Supabase **nuevo y vacío**, nunca encima de la base que está en uso.

1. Crear un proyecto nuevo en Supabase, en la misma región. Copiar su cadena de **Session pooler** como en el paso 1 de la puesta en marcha.
2. Instalar las herramientas de PostgreSQL 17, que traen `psql`:

   ```powershell
   winget install PostgreSQL.PostgreSQL.17
   ```

3. Desde la carpeta `copia`, cargar todo en una sola transacción. Si algo falla, no queda nada a medias.

   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file roles.sql --file schema.sql \
     --command 'SET session_replication_role = replica' \
     --file data.sql \
     --dbname "postgresql://postgres.<ref-nuevo>:<contraseña>@aws-0-<región>.pooler.supabase.com:5432/postgres"
   ```

   `session_replication_role = replica` apaga los disparadores mientras se cargan los datos. Así no se duplican perfiles ni movimientos de auditoría.

4. Configurar el proyecto nuevo:
   - En Authentication, desactivar el registro público, como en el original.
   - Apuntar la aplicación al proyecto nuevo: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en Cloudflare y en `.env`.
   - Volver a desplegar.

5. Verificar con un usuario real:
   - Que entre al sistema.
   - Que se vean las últimas ventas, el stock y los saldos de las cuentas corrientes.

Los usuarios entran con sus mismas contraseñas, porque se copian cifradas.

## Copia manual desde esta máquina

`node scripts/respaldar.mjs pkkasaypdkjwmsaylido` guarda todas las tablas en JSON en `respaldos/`. Hace falta haber corrido `npx supabase login` en esta máquina.

Sirve para hacer una copia rápida antes de un `db push`. No reemplaza la copia diaria: no trae la estructura ni las contraseñas de los usuarios.

## Límites

- **Repositorio público y 60 días sin cambios:** GitHub apaga los workflows programados de los repositorios públicos que pasan 60 días sin commits, y avisa por email antes de hacerlo. Si pasa, se vuelve a activar en Actions > Copia de seguridad diaria > Enable workflow. Si el repositorio pasa a privado, este límite no existe.
- **Antigüedad de las copias:** se guardan 90 días. Si hace falta una copia más vieja, bajar una por mes y guardarla aparte.
- **Plan Pro:** si se contrata Supabase Pro, Supabase suma sus propias copias diarias. Esta copia conviene dejarla igual, porque queda fuera de Supabase.
