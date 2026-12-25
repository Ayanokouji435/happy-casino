# Happy Casino

Sistema web para operar juegos con créditos de demostración, pedidos y administración en una red local.

- **Cliente web** es la interfaz en el navegador para jugadores y personal.
- **Administración web** reúne la gestión de usuarios, pedidos y reportes.
- **API** usa NestJS, Prisma y PostgreSQL. [Operación con Docker](server/CONTAINERS.md).

## Capturas

Las capturas muestran la interfaz con datos de demostración.

### Cliente · Lobby de juegos

El lobby reúne 26 juegos de demostración con filtros, búsqueda, favoritos y recientes por jugador en cada navegador. El teclado táctil permite iniciar sesión, buscar y ajustar importes sin teclado físico. El botón de pantalla completa requiere que el navegador lo permita.

Las partidas por turnos se reanudan al abrir el mismo juego. Si se interrumpe una solicitud, revisa el Historial desde el mismo navegador y usuario. «Reintentar» conserva el identificador original. «Resolver sin reenviar» recupera la respuesta o cancela el envío pendiente. En Crash el servidor usa el tiempo transcurrido y el límite seleccionado. Si se cierra la página, hay que volver al juego para liquidar la ronda.

Para comprobar las reglas de los 20 juegos nuevos ejecuta `npm run build:server` y después `node tools/check-arcade.cjs`. La prueba usa rondas deterministas sin cuentas ni base de datos.

![Lobby del Cliente web con 26 juegos y saldo de demostración](docs/screenshots/client-lobby-demo.png)

### Administración · Panel de contabilidad

![Panel de Happy Casino Admin con cifras y gráfica de demostración](docs/screenshots/administracion-contabilidad-demo.png)

## Desarrollo local en Windows

Necesitas Node.js 24, npm y Docker Desktop en modo Linux. Desde la raíz, con una base de desarrollo nueva:

```powershell
npm ci
if (!(Test-Path server/.env)) { Copy-Item server/.env.example server/.env }
```

En `server/.env`, sustituye `REEMPLAZAR` en `DATABASE_URL` por una contraseña propia con los caracteres especiales codificados para URL. Docker toma la contraseña de esa misma dirección. Si el volumen ya existe, usa la contraseña actual de PostgreSQL. Editar el archivo no cambia la contraseña del volumen.

Para cargar los datos de demostración, configura `NODE_ENV=development` y las seis variables `SEED_PASSWORD_*` con contraseñas individuales. El seed conserva las cuentas existentes.

```powershell
npm run db:up
npm exec --workspace=@happy-casino/server -- prisma db push
npm exec --workspace=@happy-casino/server -- prisma db execute --file prisma/phase2-constraints.sql --schema prisma/schema.prisma
npm run db:seed
npm run dev:server
```

La plantilla usa la base de demostración de Docker en `127.0.0.1:5432`. El seed crea cuentas y créditos de desarrollo. Las cuentas de demostración se definen en [seed.ts](server/prisma/seed.ts).

En otra terminal inicia el Cliente web y abre en el navegador la dirección que muestra Vite. Las solicitudes a `/api` se envían al servidor de desarrollo en el puerto 3000.

```powershell
npm run dev:client
```

Para abrir Administración web, ejecuta el siguiente comando en otra terminal y abre la dirección de Vite con la ruta `/owner/`.

```powershell
npm run dev:owner
```

## Instalador verificado de GitHub Actions

El [flujo de Windows](https://github.com/Ayanokouji435/happy-casino/actions/workflows/installer.yml) se ejecuta al actualizar `main`, al subir etiquetas `v*` y manualmente sobre esas referencias. Compila el servidor, prueba las reglas de los juegos y empaqueta ambas interfaces web. Un segundo trabajo certifica el ejecutable y comprueba su procedencia. Solo una etiqueta nueva activa la publicación automática en [GitHub Releases](https://github.com/Ayanokouji435/happy-casino/releases).

1. Elige una ejecución correcta del commit deseado y descarga **HappyCasino-Windows-x64**. Extrae el ZIP en una carpeta vacía. Contiene el instalador y `SHA256SUMS`.
2. Abre PowerShell en esa carpeta. Con [GitHub CLI](https://cli.github.com/) autenticada, ejecuta lo siguiente e introduce el SHA completo del commit que esperas instalar.

```powershell
$commit = Read-Host 'SHA del commit esperado (40 caracteres)'
if ($commit -notmatch '^[0-9a-f]{40}$') { throw 'SHA no válido' }
$exe = @(Get-ChildItem -File HappyCasino-Server-Setup-*.exe)
if ($exe.Count -ne 1) { throw 'Se esperaba un solo instalador' }
gh attestation verify $exe[0].FullName --repo Ayanokouji435/happy-casino --signer-workflow Ayanokouji435/happy-casino/.github/workflows/installer.yml --source-digest $commit --deny-self-hosted-runners
if ($LASTEXITCODE -ne 0) { throw 'No se pudo verificar el instalador. No lo ejecutes.' }
```

Para conservar la prueba, descarga también **HappyCasino-provenance**. Puedes añadir `--bundle .\provenance.jsonl` al comando anterior una vez extraído. La [verificación de procedencia](https://cli.github.com/manual/gh_attestation_verify) vincula el archivo con su compilación en GitHub. Windows comprueba por separado la firma Authenticode. En `v0.1.0` se sustituyó el ejecutable original por el de la [compilación b690f9e](https://github.com/Ayanokouji435/happy-casino/actions/runs/51843671002).

### Publicar una versión

1. Actualiza la versión raíz en `package.json` y `package-lock.json`, por ejemplo con `npm version 0.2.0 --no-git-tag-version`. Integra el cambio en `main` y comprueba que la compilación pase.
2. Desde el commit que quieres distribuir, crea y sube la etiqueta correspondiente, por ejemplo `git tag v0.2.0` y `git push origin v0.2.0`. La versión debe coincidir con la etiqueta sin la `v`.
3. Actions publica el mismo ejecutable verificado, `SHA256SUMS` y `provenance.jsonl`. Las versiones con sufijo, como `v0.2.0-rc.1`, se marcan como preliminares. El flujo conserva las publicaciones existentes y omite la publicación en ejecuciones manuales y actualizaciones de `main`.

## Compilación y empaquetado para Windows

Para generar el instalador del servidor necesitas NSIS 3 en la PC de compilación. Agrega `makensis.exe` al PATH o indica la ruta completa del ejecutable en `$env:MAKENSIS`. Las terminales solo requieren un navegador.

```powershell
npm ci
npm run prisma:generate --workspace=@happy-casino/server
npm run build:all
npm run dist:server
```

El instalador independiente queda en `release/HappyCasino-Server-Setup-0.1.0.exe`. Incluye las dos interfaces web. Para compilar solo esas interfaces usa `npm run build:web`.

## Instalación en una red local

1. Ejecuta **HappyCasino-Server-Setup** únicamente en la PC Windows x64 del servidor. Si falta Docker Desktop, el instalador lo descarga con WinGet. Completa la configuración de Docker y WSL 2. Si Windows pide reiniciar, vuelve a ejecutar el instalador al regresar.
2. Selecciona la IPv4 privada del servidor y reserva esa dirección en el router. El instalador prepara PostgreSQL y solicita los datos de la cuenta maestra **root** en una instalación nueva. Al actualizar, reutiliza el volumen y la cuenta existentes.
3. El instalador muestra las direcciones y la huella SHA-256 del certificado. Para que los navegadores reconozcan el certificado autofirmado, distribuye únicamente el certificado público `C:\ProgramData\Happy Casino\HappyCasino.cer` por una vía de confianza. Verifica su huella SHA-256 contra la mostrada en el servidor antes de confiar en él. En Windows puedes comprobarla con `Get-FileHash .\HappyCasino.cer -Algorithm SHA256` en PowerShell. Configura la confianza mediante la política de la red o una vez por equipo en el almacén de confianza del navegador. Nunca compartas la carpeta `Servidor` ni omitas las advertencias HTTPS.
4. Abre las direcciones en Edge o Chrome, sustituyendo la IP del ejemplo por la elegida.

| Uso | Ejemplo |
| --- | --- |
| Cliente y personal | `https://192.168.1.100:8443/` |
| Administración (Owner) | `https://192.168.1.100:8443/owner/` |

En Administración, entra como **root** para crear usuarios. Cierra la sesión al terminar en equipos compartidos. Las rutas `/admin/...` corresponden al personal de Cliente. El servidor reserva `/api` para las solicitudes de datos.

Mantén Docker Desktop en ejecución. La regla de firewall permite HTTPS por el puerto 8443 solo desde la subred local en perfiles Privado y Dominio. PostgreSQL permanece dentro de Docker. Para actualizar las interfaces vuelve a ejecutar el instalador en el servidor y recarga los navegadores.
