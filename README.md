# Happy Casino

Sistema de escritorio para operar juegos con créditos de demostración, pedidos y administración en una red local.

- **Happy Casino Client** es la aplicación Electron para jugadores y personal.
- **Happy Casino Admin** reúne la gestión de usuarios, pedidos y reportes.
- **Happy Casino Kiosk** es la terminal táctil en PyQt6. [Configuración y empaquetado](apps/machine-app/README.md).
- **API** usa NestJS, Prisma y PostgreSQL. [Operación con Docker](server/CONTAINERS.md).

## Capturas

Las capturas muestran la interfaz con datos de demostración.

### Cliente · Lobby de juegos

![Lobby de Happy Casino Client con seis juegos y saldo de demostración](docs/screenshots/client-lobby-demo.png)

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

Abre una terminal independiente para cada aplicación Electron. Desde la raíz:

```powershell
$env:HAPPY_CASINO_DEV_HTTP = '1'
npm run dev:client
```

```powershell
$env:HAPPY_CASINO_DEV_HTTP = '1'
npm run dev:owner
```

## Compilación y empaquetado para Windows

```powershell
npm ci
npm run prisma:generate --workspace=@happy-casino/server
npm run build:all
npm run dist:all
```

Los instaladores se generan en `apps/client-app/release` y `apps/owner-app/release`.

## Instalación en una red local

1. Ejecuta **HappyCasino-Owner-Setup** en la PC Windows x64 que alojará el servidor. Si falta Docker Desktop, el instalador lo descarga con WinGet. Completa las ventanas de Docker y de WSL 2 que aparezcan. Si Docker pide reiniciar Windows, vuelve a ejecutar el instalador al regresar.
2. Selecciona la IPv4 privada del servidor. El instalador prepara un volumen dedicado de PostgreSQL, crea el esquema y pregunta el nombre, los apellidos, el correo y la contraseña de la cuenta maestra **root**. Los juegos, cuentas de prueba, apuestas y saldos de demostración quedan fuera de la inicialización. El catálogo de juegos se prepara cuando se consulta por primera vez.
3. Abre **Happy Casino Admin** en la PC servidor e inicia sesión como **root**. En **Usuarios** puedes crear administradores y personal.
4. Instala **Happy Casino Client** en cada terminal táctil. Copia `C:\ProgramData\Happy Casino\Conexion-HappyCasino.json` desde el servidor y selecciónalo al abrir el cliente. El archivo contiene la dirección HTTPS y la huella del certificado. Para cambiar de servidor, abre la aplicación con `--configurar-servidor`.

El servidor publica HTTPS en el puerto 8443 de la IP seleccionada. La regla de firewall permite conexiones de la subred local en los perfiles Privado y Dominio. Si Windows muestra la red del casino como pública, cambia su perfil a Privado en la configuración de red del servidor. Reserva esa IP en el router o configúrala como fija. Mantén Docker Desktop abierto en la PC servidor mientras se usen las terminales. PostgreSQL queda en la red interna de Docker.

Puedes volver a ejecutar el instalador para continuar una preparación interrumpida. El volumen del servidor y la cuenta maestra se reutilizan cuando ya existen.
