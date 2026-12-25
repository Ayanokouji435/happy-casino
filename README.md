# Happy Casino

Sistema web para operar juegos con créditos de demostración, pedidos y administración en una red local.

- **Cliente web** es la interfaz en el navegador para jugadores y personal.
- **Administración web** reúne la gestión de usuarios, créditos demo, máquinas, pedidos y reportes.
- **API** usa NestJS, Prisma y PostgreSQL. [Operación con Docker](server/CONTAINERS.md).

## Cajas táctiles con Microsoft Edge

Instala el servidor y usa un perfil de navegador dedicado en cada caja. Configura la confianza del certificado de la red antes de vincularla. Conserva el almacenamiento del perfil al reiniciar y desactiva el guardado de contraseñas y el autocompletado. Reserva otro equipo para el panel de personal.

Al instalar el servidor escribe el nombre de la empresa y confirma la URL. Por ejemplo, «Salón Águila» genera `https://salon-aguila.local:8443/kiosk`. El certificado incluye el nombre y la IPv4 elegida. El instalador conserva el nombre en las actualizaciones. Para una instalación anterior con certificado solo por IP puedes aceptar su sustitución y distribuir de nuevo el certificado público. Antes de cambiar de origen o perfil resuelve las operaciones pendientes en el anterior. Las cajas necesitan una nueva vinculación al cambiar de perfil o dirección.

1. En `https://IP:8443/owner/machines`, un administrador o gerente introduce sección, número y nombre. Genera un código de 12 dígitos. Caduca a los cinco minutos, al usarlo o al reiniciar el servidor.
2. Tras verificar y confiar en el certificado público, copia `C:\ProgramData\Happy Casino\Abrir-Caja.cmd` del servidor a la carpeta `shell:startup` de la cuenta Windows de la caja. Puedes abrir esa carpeta desde el Explorador. Ejecuta el archivo para vincular la caja con el código. En los siguientes inicios de sesión de Windows se abrirá Edge en pantalla completa. El archivo usa un perfil persistente y asigna el nombre a la IP solo en esa instancia de Edge. Para escribir la URL en otro navegador configura la resolución del nombre en la red o usa la IP. La vinculación se guarda en ese navegador y origen. La credencial solo sirve para enviar señales de esa máquina, dura 90 días y se renueva durante los últimos 30 días de uso. El operador que la emitió debe conservar su rol y estar activo.
3. Pulsa **Toca para comenzar** para iniciar sesión como jugador. Si el navegador bloquea la pantalla completa automática, el primer toque vuelve a solicitarla. Tras 100 segundos de inactividad aparece un aviso con 20 segundos para continuar. Al agotar el tiempo o recargar, la caja vuelve al inicio. La cuenta del jugador no se guarda en el navegador. Para recuperar operaciones pendientes usa el mismo perfil y cuenta.
4. En **Máquinas** comprueba la IP y la hora de la última señal. La caja envía una señal cada 15 segundos y se considera desconectada al cabo de 45 segundos. El panel se actualiza cada 10 segundos. **Poner en mantenimiento** cierra la sesión al recibir la siguiente señal. Avisa antes al jugador. **Reactivar** habilita nuevamente el acceso. Si se pierde la vinculación, deja la ficha anterior en mantenimiento y genera un nuevo código.

El modo web controla la interfaz de juego. Para impedir salir al escritorio, configura el modo quiosco del sistema operativo y restringe la navegación a las rutas del Cliente. El acceso web normal por IP sigue disponible fuera del perfil vinculado.

### Créditos de demostración

En **Usuarios → Ajustar créditos** del panel de personal, un administrador o gerente puede sumar o restar créditos a un jugador activo. Indica una cantidad positiva de hasta dos decimales y un motivo, revisa el movimiento y confirma. Si se pierde la respuesta, vuelve a **Ajuste pendiente** en la misma pestaña y reintenta. Si cerraste la pestaña, revisa **Auditoría** antes de crear otro ajuste. El panel muestra los últimos 100 ajustes con fecha, operador, jugador, motivo y ambos saldos. El lobby visible actualiza el saldo cada 15 segundos. El jugador ve el movimiento en su billetera sin el motivo interno.

## Sesiones y control de juegos

Las cajas mantienen su aviso de inactividad a los 100 segundos y cierran a los 120. Fuera del quiosco, las interfaces cierran la sesión tras 15 minutos de inactividad. El Cliente convencional conserva su acceso durante la sesión de la pestaña. Owner solicita iniciar sesión de nuevo al recargar. Una respuesta de sesión inválida devuelve al acceso. Ante una desconexión, vuelve con la misma cuenta y perfil para resolver operaciones pendientes.

En **Owner → Juegos** el administrador puede pausar nuevas apuestas o cambiar los límites de cada juego entre 0,01 y 1000 créditos demo. Los gerentes tienen acceso de consulta. El lobby actualiza el catálogo cada 15 segundos. Si tienes una mesa abierta, vuelve a entrar para ver los límites nuevos. El servidor los aplica al iniciar cada ronda. Las estadísticas incluyen el histórico de partidas finalizadas, los créditos apostados y pagados y el número de partidas abiertas. El retorno observado incluye la devolución de apuestas y no predice resultados futuros.

## Mantenimiento en Windows

En PowerShell con la cuenta administradora del servidor y Docker Desktop en ejecución, abre la carpeta del instalador y elige la operación necesaria.

```powershell
Set-Location "$env:ProgramFiles\Happy Casino Servidor"
.\Maintenance.ps1 -Action Status
.\Maintenance.ps1 -Action Backup
```

Cada copia de PostgreSQL se restaura primero en una base temporal. El script comprueba su huella, verifica las billeteras y elimina la base de prueba. Los archivos `.dump` y `.sha256` se guardan en `C:\ProgramData\Happy Casino\Servidor\Respaldos`. Protege los dos archivos, conserva una copia fuera del equipo y vigila el espacio disponible. No hay borrado automático. La copia no incluye secretos de instalación, roles globales, certificados ni datos locales de cada navegador.

| Acción | Efecto |
| --- | --- |
| `Schedule` | Registra una tarea diaria a las 03:00 en Windows. Requiere la sesión del operador, permisos de ejecución de scripts y Docker disponible. Revisa el resultado en el Programador de tareas. |
| `Verify -Archive nombre.dump` | Verifica una copia propia del directorio de respaldos y vuelve a probar su restauración. |
| `Recover -Archive nombre.dump` | Conserva la restauración como una base separada `hc_recovery_…` en el mismo PostgreSQL. El servicio continúa con la original. |
| `Pause` | Detiene la API y las interfaces web. Avisa primero a las cajas. PostgreSQL sigue activo. |
| `Resume` | Inicia la API después del mantenimiento. Comprueba el estado con `Status`. |

Por ejemplo, `.\Maintenance.ps1 -Action Verify -Archive Casino-20260101-030000-ejemplo.dump` requiere sustituir el nombre por el mostrado por `Status`. Usa únicamente archivos de procedencia confiable. La huella ayuda a detectar alteraciones accidentales. La recuperación no sustituye automáticamente los datos de producción. El cambio de base requiere revisar datos, roles y permisos por separado.

## Actualizaciones del servidor

Para pasar de la versión 0.1.0 a la 0.2.0 ejecuta el nuevo instalador en el servidor. Desde la 0.2.0 se incluye `Update-Server.ps1`. Requiere [GitHub CLI](https://cli.github.com/) con una sesión autorizada. Abre PowerShell como administrador en el servidor y consulta la última versión estable.

```powershell
Set-Location "$env:ProgramFiles\Happy Casino Servidor"
.\Update-Server.ps1
```

Para aplicar una versión posterior, avisa al personal, deja terminar las partidas, resuelve los comandos pendientes y pon las cajas en mantenimiento. Ejecuta `.\Update-Server.ps1 -Install`. El script descarga los tres archivos de la publicación, compara SHA-256 y verifica la procedencia contra el flujo de Actions, la etiqueta y su commit. Si falla una comprobación se detiene. El instalador prueba un respaldo de la base existente antes de sustituir la API. Conserva también una copia externa del respaldo y de la configuración privada.

Tras la instalación revisa `.\Maintenance.ps1 -Action Status` y abre de nuevo Owner. Reactiva una caja de prueba antes de habilitar el resto. Las cajas vinculadas comprueban la versión al volver al inicio y cada minuto mientras están disponibles e inactivas. Recargan si detectan un cambio. Las sesiones abiertas pueden interrumpirse durante el reinicio del servidor. Las cajas anteriores a 0.2.0 requieren recarga manual.

## Prueba física de cada caja

En la pantalla inicial del quiosco, pulsa **Probar pantalla y conexión**. Toca con el dedo los nueve círculos, incluidas las esquinas, y escribe **2580** en el teclado táctil. El ratón no cuenta como contacto. El resultado indica si se registraron los nueve puntos, el código y la conexión con la misma versión del servidor. La prueba no inicia una partida ni mueve créditos.

Antes de abrir la sala, registra por caja el nombre, sección, resolución, versión, fecha y resultado. Comprueba también los siguientes pasos en el hardware instalado.

- Reinicia Windows y verifica el arranque de Edge en pantalla completa y la vinculación conservada.
- Comprueba que el toque corresponde al monitor correcto y que no hay pulsaciones dobles.
- Sin partidas abiertas, desconecta la red y comprueba el bloqueo y la vuelta al inicio al reconectar.
- Usa una cuenta de prueba para comprobar el aviso a los 100 segundos y el cierre a los 120.
- Activa y desactiva el mantenimiento desde Owner. Comprueba que la versión de la caja coincide con la del panel.

## Capturas

Las capturas muestran la interfaz con datos de demostración.

### Cliente · Lobby de juegos

El lobby reúne 26 juegos de demostración con filtros, búsqueda, favoritos y recientes por jugador en cada navegador. El teclado táctil permite iniciar sesión, buscar y ajustar importes sin teclado físico. El botón de pantalla completa requiere que el navegador lo permita.

Las partidas por turnos se reanudan al abrir el mismo juego. Si se interrumpe una solicitud, revisa el Historial desde el mismo navegador y usuario. «Reintentar» conserva el identificador original. «Resolver sin reenviar» recupera la respuesta o cancela el envío pendiente. El lobby ofrece reanudar las rondas abiertas de la cuenta, incluso si el juego está pausado. Crash se liquida en el servidor al alcanzar el límite o el punto de caída. Si se interrumpe el servicio, al reiniciar se comprueba el tiempo transcurrido y se liquidan las rondas vencidas.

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

El instalador independiente queda en `release/HappyCasino-Server-Setup-0.2.0.exe`. Incluye las dos interfaces web. Para compilar solo esas interfaces usa `npm run build:web`.

## Instalación en una red local

1. Ejecuta **HappyCasino-Server-Setup** únicamente en la PC Windows x64 del servidor. Si falta Docker Desktop, el instalador lo descarga con WinGet. Completa la configuración de Docker y WSL 2. Si Windows pide reiniciar, vuelve a ejecutar el instalador al regresar.
2. Selecciona la IPv4 privada del servidor y reserva esa dirección en el router. El instalador prepara PostgreSQL y solicita los datos de la cuenta maestra **root** en una instalación nueva. Al actualizar, reutiliza el volumen y la cuenta existentes.
3. El instalador muestra las direcciones y la huella SHA-256 del certificado. Para que los navegadores reconozcan el certificado autofirmado, distribuye únicamente el certificado público `C:\ProgramData\Happy Casino\HappyCasino.cer` por una vía de confianza. Verifica su huella SHA-256 contra la mostrada en el servidor antes de confiar en él. En Windows puedes comprobarla con `Get-FileHash .\HappyCasino.cer -Algorithm SHA256` en PowerShell. Configura la confianza mediante la política de la red o una vez por equipo en el almacén de confianza del navegador. Nunca compartas la carpeta `Servidor` ni omitas las advertencias HTTPS.
4. Usa el [acceso de las cajas](#cajas-táctiles-con-microsoft-edge) o abre estas direcciones en Edge o Chrome con la IP elegida.

| Uso | Ejemplo |
| --- | --- |
| Cliente y personal | `https://192.168.1.100:8443/` |
| Administración (Owner) | `https://192.168.1.100:8443/owner/` |

En Administración, entra como **root** para crear usuarios. Cierra la sesión al terminar en equipos compartidos. Las rutas `/admin/...` corresponden al personal de Cliente. El servidor reserva `/api` para las solicitudes de datos.

Mantén Docker Desktop en ejecución. La regla de firewall permite HTTPS por el puerto 8443 solo desde la subred local en perfiles Privado y Dominio. PostgreSQL permanece dentro de Docker. Para actualizar las interfaces vuelve a ejecutar el instalador en el servidor y recarga los navegadores.
