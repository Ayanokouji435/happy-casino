# Happy Casino

Sistema web y de escritorio para operar juegos con créditos de demostración, pedidos y administración en una red local.

- **Cliente web** es la interfaz en el navegador para jugadores y personal.
- **Happy Casino Admin** reúne la gestión de usuarios, pedidos y reportes.
- **Happy Casino Kiosk** es la terminal táctil en PyQt6. [Configuración y empaquetado](apps/machine-app/README.md).
- **API** usa NestJS, Prisma y PostgreSQL. [Operación con Docker](server/CONTAINERS.md).

## Capturas

Las capturas muestran la interfaz con datos de demostración.

### Cliente · Lobby de juegos

![Lobby del Cliente web con seis juegos y saldo de demostración](docs/screenshots/client-lobby-demo.png)

### Administración · Panel de contabilidad

![Panel de Happy Casino Admin con cifras y gráfica de demostración](docs/screenshots/administracion-contabilidad-demo.png)

### Kiosco · Acceso a la terminal

![Pantalla de inicio de sesión del kiosco Happy Casino en una sala de demostración](docs/screenshots/kiosco-acceso-demo.png)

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

Para abrir la aplicación opcional de Administración en Electron usa otra terminal.

```powershell
$env:HAPPY_CASINO_DEV_HTTP = '1'
npm run dev:owner
```

## Compilación y empaquetado para Windows

```powershell
npm ci
npm run prisma:generate --workspace=@happy-casino/server
npm run build:all
npm run dist:server
```

El instalador independiente queda en `release/HappyCasino-Server-Setup-0.1.0.exe`. Incluye las dos interfaces web. Para compilar solo esas interfaces usa `npm run build:web`. La aplicación de escritorio opcional de Administración se genera con `npm run dist:owner`.

## Instalación en una red local

1. Ejecuta **HappyCasino-Server-Setup** únicamente en la PC Windows x64 del servidor. Si falta Docker Desktop, el instalador lo descarga con WinGet. Completa la configuración de Docker y WSL 2. Si Windows pide reiniciar, vuelve a ejecutar el instalador al regresar.
2. Selecciona la IPv4 privada del servidor y reserva esa dirección en el router. El instalador prepara PostgreSQL y solicita los datos de la cuenta maestra **root** en una instalación nueva. Al actualizar, reutiliza el volumen y la cuenta existentes.
3. El instalador muestra las direcciones y la huella SHA-256 del certificado. Para que los navegadores reconozcan el certificado autofirmado, distribuye únicamente el certificado público `C:\ProgramData\Happy Casino\HappyCasino.cer` por una vía de confianza. Verifica su huella SHA-256 contra la mostrada en el servidor antes de confiar en él. En Windows puedes comprobarla con `Get-FileHash .\HappyCasino.cer -Algorithm SHA256` en PowerShell. Configura la confianza mediante la política de la red o una vez por equipo en el almacén de confianza del navegador. Nunca compartas la carpeta `Servidor` ni omitas las advertencias HTTPS.
4. Abre las direcciones en Edge o Chrome, sustituyendo la IP del ejemplo por la elegida. Las terminales web no necesitan Electron ni el archivo de conexión.

| Uso | Ejemplo |
| --- | --- |
| Cliente y personal | `https://192.168.1.100:8443/` |
| Administración (Owner) | `https://192.168.1.100:8443/owner/` |

En Administración, entra como **root** para crear usuarios. Cierra la sesión al terminar en equipos compartidos. Las rutas `/admin/...` corresponden al personal de Cliente. El servidor reserva `/api` para las solicitudes de datos.

Mantén Docker Desktop en ejecución. La regla de firewall permite HTTPS por el puerto 8443 solo desde la subred local en perfiles Privado y Dominio. PostgreSQL permanece dentro de Docker. Para actualizar las interfaces vuelve a ejecutar el instalador en el servidor y recarga los navegadores. El instalador conserva `Conexion-HappyCasino.json` para la aplicación opcional de Administración.
