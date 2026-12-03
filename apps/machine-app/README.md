# Kiosco Happy Casino

PyQt6 + requests, sin servicios externos de modelos. Solo créditos de demostración; **no dinero real**. Slots/Ruleta, precios, stock, cobros y saldos provienen del casino Nest. No se generan resultados ni pagos en el cliente.

## Preparación y configuración

Usa Python compatible con las versiones fijadas en [requirements.txt](<requirements.txt>). El entorno local verificado es Python 3.13.14, PyQt6/Qt 6.7.1 y requests 2.32.3. Desde esta carpeta:

```powershell
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
```

Copia [la plantilla](<.env.example>) a un `.env` local y configura el endpoint real. No se inventa un host ni se conserva el antiguo fallback `API_URL`. `CASINO_API_URL` es obligatorio. Por defecto `CASINO_ENV=production`; endpoints remotos necesitan HTTPS y certificado válido. Sin usuario/password/query/fragment en la URL. No se siguen redirects ni se aceptan destinos efectivos distintos. No se usa `.netrc` ni proxy/credenciales ambientales.

Para **desarrollo local explícito**, con Nest ya escuchando en loopback:

```powershell
$env:CASINO_ENV='development'
$env:CASINO_API_URL='http://127.0.0.1:3000/api'
$env:CASINO_WINDOWED='1'
.\venv\Scripts\python.exe main.py
```

HTTP remoto se rechaza siempre; HTTP también se rechaza en un ejecutable `sys.frozen`, aunque se solicite desarrollo. Un flag del servidor no decide si el canal es seguro. La recarga solo se habilita si coinciden desarrollo local explícito y `/wallet/policy` autenticado; además el servidor vuelve a exigir `NODE_ENV=development`. Una política desconocida o cuya actualización falla deshabilita la recarga.

Asigna `MACHINE_SERIAL` único y los metadatos físicos correctos antes de provisionar. La aplicación inicia en pantalla completa salvo `CASINO_WINDOWED=1`. No contiene credenciales de ejemplo ni registro público de máquinas.

## Flujo y recuperación

- Login de cliente `CLIENT`; el saldo de login no se trata como lectura actual. El lobby consulta Wallet.
- Cada apuesta, pedido o recarga reserva ID y parámetros en SQLite **antes** del POST. Doble clic y otra ventana no sustituyen un pendiente. No se reenvía automáticamente al abrir/login/navegar.
- Un timeout, 401, respuesta incompleta o fallo de conciliación **no borra** el pendiente. Reautentica la misma cuenta y revisa el ID/parámetros mostrados.
- **Recuperar** reenvía exactamente la operación guardada. **Resolver sin nueva ejecución** consulta el arbitraje atómico del servidor: recupera lo ya ejecutado o cancela definitivamente lo aún no ejecutado. No revierte cobros confirmados.
- Antes de confirmar se valida acuse, propietario/identidades/parámetros y se consulta ronda/pedido y Wallet actuales. Un acuse viejo de pedido `PENDING` no oculta un estado actual `READY`.
- Datos dañados con ID válido quedan en cuarentena: no se inventa un payload ni se reenvía. Solo una cancelación verificable permite limpiarlo; un resultado completado sin intención original requiere soporte. No borres el archivo para abandonar una operación incierta.
- Pedidos se consultan por polling autenticado cada 3 s; no hay broadcasts. Al cerrar sesión se eliminan datos visibles y se ignoran resultados de la generación anterior.

SQLite usa transacciones `BEGIN IMMEDIATE`, `synchronous=FULL`, compare/delete por ID y ámbito endpoint+usuario. Solo guarda identificadores/parámetros, **no tokens, contraseñas ni respuestas**. En Windows reside bajo `%LOCALAPPDATA%/HappyCasinoKiosk/pending-v1.sqlite3`; en otros sistemas, la ruta de datos del usuario indicada en [configuración](<config.py>). Un fallo de almacenamiento bloquea nuevos comandos. No modifica el schema PostgreSQL del casino.

## Telemetría de máquina

En login, **Configurar telemetría · operador** requiere una cuenta real ADMIN/MANAGER. Su contraseña se limpia del campo y su sesión no se convierte en sesión de juego. Solo permanece en memoria un permiso HS256 de hasta una hora para ping de ese serial; no permite Wallet ni login de usuario. El backend comprueba firma, finalidad, serial, expiración y máquina/operador activos. 401/403 invalidan el permiso local; un operador debe provisionar de nuevo. Al reiniciar el proceso no se restaura un JWT de máquina desde disco.

Toda red y espera SQLite se ejecuta en workers; callbacks solo afectan la sesión/generación vigente. Hay timeouts connect/read y controles de busy previos al dispatch. Cerrar la GUI no espera bloqueando por requests pendientes.

## Empaquetado Windows con PyInstaller

El build reproducible está fijado para Windows x64 y Python 3.13.14. `requirements-build.txt` combina `requirements.txt` con las versiones resueltas exactas del toolchain/runtime probado, incluyendo PyInstaller 6.22.3 y `pyinstaller-hooks-contrib` 2026.9. No instala dependencias en la raíz del repositorio:

```powershell
cd apps/machine-app
python -m venv venv
.\venv\Scripts\python.exe -m pip install --no-cache-dir -r requirements-build.txt
.\build.ps1
```

`build.ps1` exige la venv con Python 3.13.14 x64, comprueba la versión exacta de PyInstaller y `pip check`, usa [el spec versionado](<packaging/HappyCasinoKiosk.spec>) y falla si no queda `dist/HappyCasinoKiosk.exe`. Fija temporalmente `PYINSTALLER_CONFIG_DIR` a `.pyinstaller/` dentro de esta carpeta para que `--clean` no modifique la caché global del usuario; se restaura el entorno al terminar. El spec compila `main.py` como ejecutable de un solo archivo y sin consola, sin `datas` de proyecto: no incorpora `.env`, credenciales, base SQLite, ni recursos externos. Los hooks PyInstaller de PyQt6 resuelven sus DLL/plugins Qt (incluida la plataforma Windows); la interfaz solo usa fuentes del sistema, no se redistribuyen fuentes ni iconos inexistentes. El exe local queda en `dist/`; temporales en `build/`.

El `.env` local no se empaqueta y no debe copiarse al exe. Antes de iniciarlo, el supervisor debe proporcionar `CASINO_API_URL` HTTPS aprobado, `CASINO_ENV=production` y el serial único/metadata de la máquina mediante su entorno. No se inventa un host; `config.py` conserva fail-closed si falta URL y la app congelada rechaza HTTP incluso con modo development. Para un arranque headless sin endpoint (solo prueba UI/fail-closed, no API), desde esta carpeta:

```powershell
$env:QT_QPA_PLATFORM='offscreen'
$env:PYTHON_DOTENV_DISABLED='1'
$env:CASINO_WINDOWED='1'
$env:CASINO_ENV='production'
Remove-Item Env:CASINO_API_URL -ErrorAction SilentlyContinue
$exe = (Resolve-Path .\dist\HappyCasinoKiosk.exe).Path
$beforePids = @(Get-CimInstance Win32_Process -Filter "Name = 'HappyCasinoKiosk.exe'" | Where-Object { $_.ExecutablePath -ieq $exe } | Select-Object -ExpandProperty ProcessId)
try {
    Start-Process -FilePath $exe
    Start-Sleep -Seconds 8
    $after = @(Get-CimInstance Win32_Process -Filter "Name = 'HappyCasinoKiosk.exe'" | Where-Object { $_.ExecutablePath -ieq $exe })
    $newPids = @($after | Where-Object { $beforePids -notcontains $_.ProcessId } | Select-Object -ExpandProperty ProcessId)
    if ($newPids.Count -eq 0) { throw 'El kiosco empaquetado se cerró inesperadamente' }
    Write-Output 'Kiosco activo sin URL; prueba de arranque/fail-closed, no de API.'
}
finally {
    $newPids = @(Get-CimInstance Win32_Process -Filter "Name = 'HappyCasinoKiosk.exe'" | Where-Object { $_.ExecutablePath -ieq $exe -and $beforePids -notcontains $_.ProcessId } | Select-Object -ExpandProperty ProcessId)
    if ($newPids.Count -gt 0) { Stop-Process -Id $newPids -Force }
}
```

La máquina comprobada no tiene `signtool` ni Windows SDK de firma; el exe producido es unsigned y solo se valida localmente. Este build/start smoke no equivale a instalador firmado, certificados/provisioning reales o aprobación de despliegue.
