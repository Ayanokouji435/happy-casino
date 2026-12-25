# Run as the Windows server operator with access to the private installation directory.
param(
    [ValidateSet('Backup','Verify','Recover','Status','Pause','Resume','Schedule')]
    [string]$Action = 'Status',
    [string]$Archive
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$private = Join-Path $env:ProgramData 'Happy Casino\Servidor'
$backups = Join-Path $private 'Respaldos'
$project = 'happy-casino-lan'
$cli = (Get-Command docker.exe -CommandType Application -ErrorAction Stop).Source

function Invoke-Engine([string[]]$Command) {
    $ErrorActionPreference = 'Continue'
    $output = & $cli --context desktop-linux @Command
    if ($LASTEXITCODE -ne 0) { throw "Docker no completó $($Command[0])." }
    return $output
}

function Find-Service([string]$Name) {
    $ids = @(Invoke-Engine @('ps','-aq','--filter',"label=com.docker.compose.project=$project",
        '--filter',"label=com.docker.compose.service=$Name",'--filter','label=com.docker.compose.oneoff=False'))
    if ($ids.Count -ne 1) { throw "No se encontró una única instancia de $Name en $project." }
    return $ids[0]
}

function Invoke-Database([string[]]$Command) {
    Invoke-Engine (@('exec','-u','postgres',$db) + $Command)
}

if (!(Test-Path -LiteralPath (Join-Path $private 'server.env') -PathType Leaf)) { throw 'Instalación no disponible.' }
if ($Action -eq 'Schedule') {
    $task = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument (
        '-NoProfile -File "' + $PSCommandPath + '" -Action Backup')
    $trigger = New-ScheduledTaskTrigger -Daily -At '03:00'
    $options = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 30)
    Register-ScheduledTask -TaskName 'HappyCasino-Backup' -Action $task -Trigger $trigger -Settings $options -RunLevel Highest
    return
}
$db = Find-Service 'postgres'
if ($Action -in 'Pause','Resume','Status') {
    $api = Find-Service 'api'
    if ($Action -eq 'Resume') { Invoke-Engine @('start',$api) }
    if ($Action -eq 'Pause') { Invoke-Engine @('stop',$api) }
    Invoke-Engine @('inspect','--format','{{.Name}} {{.State.Status}}',$db,$api)
    if (Test-Path -LiteralPath $backups) {
        Get-ChildItem -LiteralPath $backups -Filter '*.dump' | Sort-Object LastWriteTime -Descending |
            Select-Object -First 5 Name,Length,LastWriteTime
    }
    return
}

if (!(Test-Path -LiteralPath $backups)) { New-Item -ItemType Directory -Path $backups | Out-Null }
if ((Get-Item -LiteralPath $backups).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Carpeta de respaldo no válida.' }
$owner = Invoke-Database @('printenv','POSTGRES_USER')
$source = Invoke-Database @('printenv','POSTGRES_DB')
if ($owner -ne 'happy_casino_owner' -or $source -ne 'happy_casino') { throw 'Base ajena al instalador.' }
$id = [guid]::NewGuid().ToString('N')
$remote = "/tmp/hc-$id.dump"
$target = "hc_recovery_$id"
$created = $false
$keep = $false
$part = Join-Path $backups "$id.part"
try {
    if ($Action -eq 'Backup') {
        Invoke-Database @('pg_dump','-U',$owner,'-Fc','-f',$remote,$source)
        Invoke-Engine @('cp',"${db}:$remote",$part)
        $Archive = $part
    } else {
        if ($Archive -notmatch '\A[\w-]+\.dump\z') { throw 'Indica el nombre de una copia local.' }
        $Archive = Join-Path $backups $Archive
        $expected = (Get-Content -LiteralPath "$Archive.sha256" -Raw).Trim()
        if ((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash -ne $expected) { throw 'La huella del respaldo no coincide.' }
    }
    $digest = (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash
    if ($Action -ne 'Backup') {
        Invoke-Engine @('cp',$Archive,"${db}:$remote")
        Invoke-Engine @('exec','-u','root',$db,'chown','postgres:postgres',$remote)
    }
    $inside = Invoke-Database @('sha256sum',$remote)
    if ($inside.Split(' ')[0] -ne $digest) { throw 'La transferencia del respaldo falló.' }
    Invoke-Database @('createdb','-U',$owner,'-T','template0',$target)
    $created = $true
    Invoke-Database @('pg_restore','-U',$owner,'--single-transaction','-d',$target,$remote)
    $query = 'REVOKE CREATE, TEMPORARY ON DATABASE ' + $target + ' FROM PUBLIC'
    Invoke-Database @('psql','-X','-U',$owner,'-d',$target,'-v','ON_ERROR_STOP=1','-c',$query)
    $check = 'SELECT count(*) FROM public."Wallet" w LEFT JOIN public."User" u ON w."userId"=u.id WHERE u.id IS NULL OR w.balance < 0;'
    $invalid = $check | & $cli --context desktop-linux exec -i -u postgres $db psql -X -At -U $owner -d $target -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0 -or $invalid -ne '0') { throw 'La copia no superó la comprobación de billeteras.' }
    if ($Action -eq 'Backup') {
        $file = Join-Path $backups ("Casino-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + "-$id.dump")
        [IO.File]::WriteAllText("$file.sha256",$digest)
        [IO.File]::Move($part,$file)
        Write-Output "Copia verificada: $file"
    } elseif ($Action -eq 'Recover') {
        $keep = $true
        Write-Output "Base recuperada: $target. La base original sigue activa."
    } else { Write-Output 'Restauración de prueba correcta.' }
} finally {
    try {
        if ($created -and !$keep) { Invoke-Database @('dropdb','-U',$owner,$target) }
    } finally {
        if (Test-Path -LiteralPath $part) { Remove-Item -LiteralPath $part }
        Invoke-Database @('rm','-f',$remote)
    }
}
