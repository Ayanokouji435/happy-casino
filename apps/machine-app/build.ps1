[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$root = $PSScriptRoot
$python = Join-Path $root 'venv\Scripts\python.exe'
$spec = Join-Path $root 'packaging\HappyCasinoKiosk.spec'
$dist = Join-Path $root 'dist'
$work = Join-Path $root 'build'
$executable = Join-Path $dist 'HappyCasinoKiosk.exe'
$expectedPython = 'Python 3.13.14'
$expectedVersion = '6.22.3'

if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    throw "Falta el entorno Windows del kiosco: $python. Crea venv e instala requirements-build.txt."
}
if (-not (Test-Path -LiteralPath $spec -PathType Leaf)) {
    throw "Falta el spec versionado de PyInstaller: $spec"
}

$previousConfigDir = $env:PYINSTALLER_CONFIG_DIR
$env:PYINSTALLER_CONFIG_DIR = Join-Path $root '.pyinstaller'
try {
    $pythonRuntime = & $python --version
    if ($LASTEXITCODE -ne 0) {
        throw 'No se pudo consultar la versión de Python en venv.'
    }
    if (([string]$pythonRuntime).Trim() -ne $expectedPython) {
        throw "Intérprete incompatible: $pythonRuntime; se requiere $expectedPython."
    }
    $pythonIs64Bit = & $python -c 'import sys; print(sys.maxsize > 2**32)'
    if ($LASTEXITCODE -ne 0) {
        throw 'No se pudo consultar la arquitectura de Python en venv.'
    }
    if (([string]$pythonIs64Bit).Trim() -ne 'True') {
        throw 'El kiosco Windows requiere Python de 64 bits.'
    }

    $actualVersion = & $python -m PyInstaller --version
    if ($LASTEXITCODE -ne 0) {
        throw 'PyInstaller no está instalado en venv; instala requirements-build.txt.'
    }
    if (([string]$actualVersion).Trim() -ne $expectedVersion) {
        throw "Versión PyInstaller inesperada: $actualVersion; se requiere $expectedVersion."
    }

    & $python -m pip check
    if ($LASTEXITCODE -ne 0) {
        throw 'El entorno de empaquetado tiene dependencias incompatibles; vuelve a instalar requirements-build.txt.'
    }

    Write-Output "Empaquetando con Python $expectedPython y PyInstaller $expectedVersion desde el spec versionado..."
    & $python -m PyInstaller --noconfirm --clean --distpath $dist --workpath $work $spec
    $buildExitCode = $LASTEXITCODE
    if ($buildExitCode -ne 0) {
        throw "PyInstaller falló con exit code $buildExitCode."
    }
    if (-not (Test-Path -LiteralPath $executable -PathType Leaf)) {
        throw "PyInstaller terminó sin crear el ejecutable esperado: $executable"
    }

    $artifact = Get-Item -LiteralPath $executable
    Write-Output ("Creado: {0} ({1:N0} bytes)" -f $artifact.FullName, $artifact.Length)
}
finally {
    if ($null -eq $previousConfigDir) {
        Remove-Item Env:PYINSTALLER_CONFIG_DIR -ErrorAction SilentlyContinue
    } else {
        $env:PYINSTALLER_CONFIG_DIR = $previousConfigDir
    }
}
