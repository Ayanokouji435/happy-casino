# Check the stable channel by default. Installation is an explicit operator action.
param([switch]$Install)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$repo = 'Ayanokouji435/happy-casino'
$directory = Join-Path $env:ProgramData 'Happy Casino\Servidor'
$current = (Get-Content -LiteralPath (Join-Path $directory 'installed.version') -Raw).Trim()
$gh = (Get-Command gh.exe -CommandType Application -ErrorAction Stop).Source

function Invoke-GitHub([string[]]$Command) {
    $ErrorActionPreference = 'Continue'
    $result = & $gh @Command
    if ($LASTEXITCODE) { throw 'GitHub no pudo completar la consulta, descarga o verificación.' }
    return $result
}

function Read-StableVersion([string]$Value) {
    if ($Value -cnotmatch '\A(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\z') {
        throw 'El canal de actualización requiere versiones estables.'
    }
    return [version]$Value
}

$tag = Invoke-GitHub @('release','view','--repo',$repo,'--json','tagName','--jq','.tagName')
if (!$tag -or !$tag.StartsWith('v')) { throw 'Etiqueta de versión no válida.' }
$latest = $tag.Substring(1)
Write-Host "Instalada $current · Última estable $latest"
if ((Read-StableVersion $latest) -le (Read-StableVersion $current)) {
    Write-Host 'No hay una versión posterior disponible.'
    return
}
if (!$Install) {
    Write-Host 'Para actualizar durante el mantenimiento, ejecuta Update-Server.ps1 -Install.'
    return
}

$commit = Invoke-GitHub @('api',"repos/$repo/commits/refs/tags/$tag",'--jq','.sha')
if ($commit -cnotmatch '\A[0-9a-f]{40}\z') { throw 'No se pudo identificar el commit.' }
$name = "HappyCasino-Server-Setup-$latest.exe"
$stage = Join-Path $directory ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    Invoke-GitHub @('release','download',$tag,'--repo',$repo,'--dir',$stage,
        '--pattern',$name,'--pattern','SHA256SUMS','--pattern','provenance.jsonl')
    $exe = Join-Path $stage $name
    $manifest = (Get-Content -LiteralPath (Join-Path $stage 'SHA256SUMS') -Raw).Trim()
    $hash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash
    if ($manifest -ne "$hash  $name") { throw 'El instalador no coincide con SHA256SUMS.' }
    Invoke-GitHub @('attestation','verify',$exe,'--repo',$repo,'--bundle',(Join-Path $stage 'provenance.jsonl'),
        '--signer-workflow',"$repo/.github/workflows/installer.yml",'--source-digest',$commit,
        '--source-ref',"refs/tags/$tag",'--deny-self-hosted-runners')
    Write-Host "Procedencia verificada para $tag. El instalador hará un respaldo antes de cambiar la API."
    $process = Start-Process -FilePath $exe -Wait -PassThru -WindowStyle Normal
    if ($process.ExitCode -ne 0) { throw 'Actualización incompleta. Revisa el instalador y el estado del servidor.' }
    $installed = (Get-Content -LiteralPath (Join-Path $directory 'installed.version') -Raw).Trim()
    if ($installed -ne $latest) { throw 'No se confirmó la versión nueva.' }
    Write-Host "Actualización completada a $installed."
} finally {
    foreach ($file in @($name,'SHA256SUMS','provenance.jsonl')) {
        $path = Join-Path $stage $file
        if (Test-Path -LiteralPath $path -PathType Leaf) { Remove-Item -LiteralPath $path }
    }
    if (!(Get-ChildItem -LiteralPath $stage -Force)) { Remove-Item -LiteralPath $stage }
}
