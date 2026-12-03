# Backend Docker y artefactos Windows

## Diseño

- [Dockerfile](<Dockerfile>): Node24.21.0 bookworm-slim, etapas tools/dependencias/runtime. Linux Prisma generado explícitamente, OpenSSL/CA y bcrypt6 precompilado. Instalación/prune sin lifecycle scripts implícitos. Npm retiene un peer opcional Prisma CLI: una [utilidad de build](<container/prune-runtime.cjs>) valida cwd/plataforma/ruta real y retira únicamente ese CLI de la nueva capa. No toca host ni cliente/engine generado.
- Runtime UID1000, root filesystem de solo lectura, sin capabilities/elevación, sin CLI Nest/Prisma, seed, inicializador, harness, kiosco ni env/llaves. [Contexto excluido](<../.dockerignore>). Health verifica consulta DB y401 de ruta protegida, no solo proceso vivo.
- [Compose raíz](<../docker-compose.yml>): PostgreSQL16.15 privado, sin publicar5432; volumen nombrado por proyecto. API publicada **solo127.0.0.1**. HTTPS debe terminar en proxy externo con certificado válido para Windows/Chromium antes de cualquier distribución real.
- `POSTGRES_USER/PASSWORD` son solo administrador inicial/servicio bootstrap. API recibe exclusivamente `APP_DATABASE_USER/PASSWORD` bajo sus nombres de conexión, no el secreto administrador. Ambas identidades y contraseñas deben ser distintas, sin defaults. Schema/DB/puerto se derivan sin concatenar credenciales: se percent-encodean caracteres reservados.
- El principal de API tiene LOGIN y DML/USAGE/CONNECT; no SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, membresías, propiedad ni CREATE/TEMP/TRUNCATE/ALTER. El bootstrap revoca CREATE/TEMP de PUBLIC **solo en una base vacía confirmada**. Startup normal comprueba principal y catálogo por SELECT; nunca migra, crea/siembra ni cambia defaults read-only. Después permite transacciones normales de la aplicación.

## Preparación controlada de base NUEVA

No usar el proyecto/volumen de desarrollo ni un nombre de proyecto ya ocupado. No adjuntar un volumen anterior ni apuntar a una DB con datos. Nunca reset/drop, aceptar pérdida de datos, borrar volúmenes o ejecutar seed productivo. Conservar el proyecto/volumen para respaldo y diagnóstico.

Ejemplo PowerShell desde raíz; los valores de usuario/DB los elige el operador, y las claves se generan sin imprimirlas:

```powershell
$Project = Read-Host 'Nombre NUEVO y exclusivo del proyecto Compose'
$env:POSTGRES_USER = Read-Host 'Usuario administrador NUEVO de bootstrap'
$env:APP_DATABASE_USER = Read-Host 'Usuario API NUEVO y distinto'
$env:POSTGRES_DB = Read-Host 'Base NUEVA'
$env:POSTGRES_PASSWORD = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:APP_DATABASE_PASSWORD = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:JWT_SECRET = node -p "require('node:crypto').randomBytes(48).toString('hex')"
$env:POSTGRES_SCHEMA = 'public'
docker compose --project-name $Project --profile bootstrap config --quiet
docker compose --project-name $Project --profile bootstrap build api initialize
docker compose --project-name $Project up -d postgres
$env:INIT_EMPTY_DATABASE = 'CONFIRM_EMPTY_DATABASE_ONLY'
docker compose --project-name $Project --profile bootstrap run --rm initialize
$env:INIT_EMPTY_DATABASE = $null
# Solo si bootstrap terminó exit0:
docker compose --project-name $Project up -d api
docker compose --project-name $Project ps
```

No ejecutar `config` sin `--quiet`: imprimiría secretos resueltos. No pasar claves como argumentos CLI, guardar `.env` real en repositorio o pegar salida de inspect/env. El ejemplo deja claves en memoria de la sesión; guardarlas/rotarlas mediante un gestor de secretos autorizado antes de un uso real. Las variables de entorno son visibles a administradores del host/Docker, no constituyen una bóveda.

El perfil `bootstrap` nunca arranca implícitamente con la API. Exige `CONFIRM_EMPTY_DATABASE_ONLY`, bloqueo transaccional no bloqueante, catálogo vacío de **toda la base** y rol solicitado inexistente antes de cambios. Crea schema actual con Prisma db push sin generate/seed ni flags destructivos, aplica CHECK de rondas y concede acceso limitado al nuevo rol. La migración histórica inicial no representa schema actual y no se ejecuta. Inicialización concurrente o repetida falla preservando destino. Si queda creación parcial por fallo, **no reintentar reparando automáticamente**: detener y revisar el volumen conservado.

Una DB existente/incompleta no se adopta ni migra aquí: startup falla cerrado si principal/catalog incompatibles. Preparar migración/grants por operador autorizado, respaldo y revisión independiente fuera del bootstrap; no reutilizarlo para conceder acceso a DB poblada.

## Rotación y recuperación

No se rotan contraseñas automáticamente. Cambiar una variable no cambia la clave almacenada en PostgreSQL, y repetir bootstrap está prohibido. Para rotar acceso API: respaldar/verificar destino; con administrador autorizado usar `psql` interactivo `\password` (no SQL con password literal en archivos/historial/logs); actualizar secreto `APP_DATABASE_PASSWORD` en gestor/entorno y recrear solo API con el mismo proyecto/volumen, con aprobación de despliegue. Verificar login/saldos y retirar clave anterior. Cambiar JWT invalida tokens existentes: planificar nueva autenticación. Rotar administrador por separado; nunca enviarlo al servicio API.

Para detener pruebas propias sin pérdida de datos: `docker compose --project-name $Project stop api postgres`. El volumen se conserva. Backups/restauración, certificados, firewall/proxy, firma y mínimos recursos operativos requieren plan propio antes de producción; no están certificados por estos smokes.
