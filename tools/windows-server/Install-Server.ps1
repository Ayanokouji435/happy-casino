# Windows PowerShell 5.1, launched interactively by the elevated NSIS installer.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$OutputEncoding = [Text.UTF8Encoding]::new($false)

function Set-InstallDirectory([string]$Path, [switch]$Public) {
    if (!(Test-Path -LiteralPath $Path)) { New-Item -ItemType Directory -Path $Path | Out-Null }
    $item = Get-Item -LiteralPath $Path -Force
    if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'La instalación requiere una carpeta local.'
    }
    $owner = (Get-Acl -LiteralPath $Path).GetOwner([Security.Principal.SecurityIdentifier]).Value
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    if ($owner -notin @('S-1-5-18', 'S-1-5-32-544', $user)) {
        throw 'La carpeta existente pertenece a otra cuenta de Windows.'
    }
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true, $false)
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))
    $entries = @{ 'S-1-5-18' = 'FullControl'; 'S-1-5-32-544' = 'FullControl' }
    $entries[$user] = 'FullControl'
    if ($Public) { $entries['S-1-5-32-545'] = 'ReadAndExecute' }
    foreach ($entry in $entries.GetEnumerator()) {
        $sid = [Security.Principal.SecurityIdentifier]::new($entry.Key)
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
            $sid, $entry.Value, 'ContainerInherit, ObjectInherit', 'None', 'Allow'))
    }
    Set-Acl -LiteralPath $Path -AclObject $acl
}

function Assert-InstallFile([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        $item = Get-Item -LiteralPath $Path -Force
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'Se encontró un archivo de configuración incompatible con la instalación.'
        }
    }
}

function Write-InstallFile([string]$Path, $Value) {
    Assert-InstallFile $Path
    $temporary = Join-Path (Split-Path -Parent $Path) ([Guid]::NewGuid().ToString('N') + '.tmp')
    $previous = $temporary + '.old'
    try {
        if ($Value -is [byte[]]) { [IO.File]::WriteAllBytes($temporary, $Value) }
        else { [IO.File]::WriteAllText($temporary, $Value, [Text.UTF8Encoding]::new($false)) }
        if (Test-Path -LiteralPath $Path) { [IO.File]::Replace($temporary, $Path, $previous) }
        else { [IO.File]::Move($temporary, $Path) }
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
        if (Test-Path -LiteralPath $previous) { Remove-Item -LiteralPath $previous }
    }
}

function New-InstallSecret {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = [byte[]]::new(32)
        $rng.GetBytes($bytes)
        return [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    } finally { $rng.Dispose() }
}

function Find-Docker {
    foreach ($dir in @("$env:ProgramFiles\Docker\Docker", "$env:LOCALAPPDATA\Programs\DockerDesktop")) {
        $cli = Join-Path $dir 'resources\bin\docker.exe'
        if (Test-Path -LiteralPath $cli -PathType Leaf) {
            return @{ CLI = $cli; Desktop = (Join-Path $dir 'Docker Desktop.exe') }
        }
    }
}

function Test-DockerEngine([string]$CLI) {
    $ErrorActionPreference = 'Continue'
    $endpoint = & $CLI context inspect desktop-linux --format '{{.Endpoints.docker.Host}}' 2>$null
    if ($LASTEXITCODE -ne 0 -or $endpoint -ne 'npipe:////./pipe/dockerDesktopLinuxEngine') { return $false }
    $type = & $CLI --context desktop-linux info --format '{{.OSType}}' 2>$null
    return ($LASTEXITCODE -eq 0 -and $type -eq 'linux')
}

function Initialize-Docker {
    $docker = Find-Docker
    if (!$docker) {
        $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
        if (!$winget) { throw 'Habilita WinGet mediante el Instalador de aplicaciones de Microsoft y vuelve a ejecutar este instalador.' }
        Write-Host 'Descargando Docker Desktop. Completa las pantallas de instalación de Docker.'
        & $winget.Source install --id Docker.DockerDesktop --exact --source winget --interactive
        if ($LASTEXITCODE -ne 0) { throw 'WinGet no completó la instalación de Docker Desktop. Revisa su mensaje y reintenta.' }
        $docker = Find-Docker
        if (!$docker) { throw 'Docker Desktop requiere terminar su instalación o reiniciar Windows.' }
    }
    if (!(Test-DockerEngine $docker.CLI)) {
        Write-Host 'Iniciando Docker Desktop. Completa su configuración inicial, incluidas sus condiciones y WSL 2 si lo solicita.'
        Start-Process -FilePath $docker.Desktop -WindowStyle Normal
        $deadline = [DateTime]::UtcNow.AddMinutes(4)
        do { Start-Sleep -Seconds 3 }
        until ((Test-DockerEngine $docker.CLI) -or [DateTime]::UtcNow -ge $deadline)
        if (!(Test-DockerEngine $docker.CLI)) {
            throw 'Docker Desktop aún no está listo. Completa la configuración o el reinicio solicitado y ejecuta de nuevo el instalador.'
        }
    }
    $script:DockerExe = $docker.CLI
}

function Read-ServerAddress([hashtable]$Settings) {
    $addresses = @(Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred |
        Where-Object { $_.IPAddress -match '^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)' } |
        Select-Object -ExpandProperty IPAddress -Unique)
    if (!$addresses.Count) { throw 'Conecta el servidor a la red local con una dirección IPv4 privada.' }
    if ($Settings.ContainsKey('HC_SERVER_IP')) {
        if ($Settings.HC_SERVER_IP -notin $addresses) {
            throw "Restablece la IP configurada $($Settings.HC_SERVER_IP) en este equipo y reintenta."
        }
        return $Settings.HC_SERVER_IP
    }
    Write-Host ('Direcciones IPv4 en este equipo: ' + ($addresses -join ', '))
    $suggested = @(Get-NetIPConfiguration |
        Where-Object IPv4DefaultGateway |
        ForEach-Object { $_.IPv4Address.IPAddress } |
        Where-Object { $_ -in $addresses } |
        Select-Object -First 1)
    $defaultIP = if ($suggested.Count) { $suggested[0] } else { $addresses[0] }
    do {
        $ip = (Read-Host "IP que usarán las terminales [$defaultIP]").Trim()
        if (!$ip) { $ip = $defaultIP }
        if ($ip -notin $addresses) { Write-Host 'Elige una dirección de la lista.' }
    } while ($ip -notin $addresses)
    return $ip
}

function ConvertTo-CompanyHost([string]$Company) {
    $normalized = $Company.ToLowerInvariant().Normalize([Text.NormalizationForm]::FormD)
    $label = (($normalized -replace '\p{Mn}', '') -replace '[^a-z0-9]+', '-').Trim('-')
    if ($label.Length -gt 63 -or $label -notmatch '[a-z]' -or $label -match '^xn--') {
        throw 'Usa un nombre con letras y hasta 63 caracteres en la dirección.'
    }
    return "$label.local"
}

function Read-CompanyHost {
    while ($true) {
        $company = (Read-Host 'Nombre de la empresa para la URL [Happy Casino]').Trim()
        if (!$company) { $company = 'Happy Casino' }
        try { $dnsName = ConvertTo-CompanyHost $company }
        catch { Write-Host $_.Exception.Message; continue }
        Write-Host "Dirección de las cajas: https://$($dnsName):8443/kiosk"
        if ((Read-Host '¿Usar esta dirección? [S/n]') -notmatch '^n') { return $dnsName }
    }
}

function New-EdgeLauncher([string]$DnsName, [string]$IP) {
    if ($DnsName -cnotmatch '\A[a-z0-9][a-z0-9-]{0,62}\.local\z' -or
        $IP -notmatch '\A[0-9]{1,3}(\.[0-9]{1,3}){3}\z' -or !([Net.IPAddress]::TryParse($IP, [ref]$null))) {
        throw 'Dirección de la caja inválida.'
    }
    # Isolate the persistent cabinet profile and resolve only this host inside Edge.
    return (@(
        '@echo off'
        'setlocal'
        'set "edge=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"'
        'if not exist "%edge%" set "edge=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"'
        'if not exist "%edge%" set "edge=%LOCALAPPDATA%\Microsoft\Edge\Application\msedge.exe"'
        'if not exist "%edge%" (echo Microsoft Edge no disponible. & pause & exit /b 1)'
        ('start "" "%edge%" --user-data-dir="%LOCALAPPDATA%\HappyCasino\Caja-{0}" --no-first-run --start-fullscreen --host-resolver-rules="MAP {0} {1}" "https://{0}:8443/kiosk"' -f $DnsName, $IP)
        ''
    ) -join "`r`n")
}

function Get-ServerCertificate([string]$IP, [string]$Directory, [string]$Passphrase) {
    $pfx = Join-Path $Directory 'server.pfx'
    $pem = Join-Path $Directory 'server.pem'
    Assert-InstallFile $pfx
    Assert-InstallFile $pem
    $secure = ConvertTo-SecureString $Passphrase -AsPlainText -Force
    $installed = $null
    $issued = $null
    $dnsName = $null
    $tempPfx = Join-Path $Directory ([Guid]::NewGuid().ToString('N') + '.pfx')
    try {
        if (Test-Path -LiteralPath $pfx) {
            $installed = [Security.Cryptography.X509Certificates.X509Certificate2]::new(
                $pfx, $secure, [Security.Cryptography.X509Certificates.X509KeyStorageFlags]::EphemeralKeySet)
            $current = $installed.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::DnsName, $false)
            if ($current -cmatch '\A[a-z0-9][a-z0-9-]{0,62}\.local\z') {
                $dnsName = $current
            } else {
                Write-Host 'El certificado actual solo permite acceso por IP. Para añadir la empresa hay que volver a distribuir el certificado y vincular las cajas en la nueva dirección.'
                if ((Read-Host '¿Emitir el nuevo certificado ahora? [s/N]') -match '^s') {
                    $installed.Dispose()
                    $installed = $null
                }
            }
        }
        if (!$installed) {
            $dnsName = Read-CompanyHost
            $options = @{
                Type = 'SSLServerAuthentication'
                Subject = "CN=$dnsName"
                TextExtension = "2.5.29.17={text}DNS=$dnsName&IPAddress=$IP"
                KeyExportPolicy = 'Exportable'
                CertStoreLocation = 'Cert:\CurrentUser\My'
                HashAlgorithm = 'SHA256'
                NotAfter = (Get-Date).AddYears(3)
            }
            $issued = New-SelfSignedCertificate @options
            Export-PfxCertificate -Cert $issued -FilePath $tempPfx -Password $secure -CryptoAlgorithmOption AES256_SHA256 | Out-Null
            if (Test-Path -LiteralPath $pfx) { Write-InstallFile $pfx ([IO.File]::ReadAllBytes($tempPfx)) }
            else { [IO.File]::Move($tempPfx, $pfx) }
            $installed = $issued
        }
        if ($installed.NotAfter -le (Get-Date)) { throw 'El certificado HTTPS del servidor venció.' }
        $base64 = [Convert]::ToBase64String($installed.RawData, [Base64FormattingOptions]::InsertLineBreaks)
        $lines = @('-----BEGIN CERTIFICATE-----', $base64, '-----END CERTIFICATE-----', '')
        Write-InstallFile $pem ($lines -join [Environment]::NewLine)
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            return @{
                Pin = [BitConverter]::ToString($sha.ComputeHash($installed.RawData)).Replace('-', '').ToLowerInvariant()
                DnsName = $dnsName
            }
        }
        finally { $sha.Dispose() }
    } finally {
        $secure.Dispose()
        if ($issued) {
            Remove-Item -LiteralPath ("Cert:\CurrentUser\My\" + $issued.Thumbprint) -DeleteKey -ErrorAction SilentlyContinue
        }
        if ($installed) { $installed.Dispose() }
        if (Test-Path -LiteralPath $tempPfx) { Remove-Item -LiteralPath $tempPfx }
    }
}

function Invoke-Compose([string[]]$Command) {
    $ErrorActionPreference = 'Continue'
    $base = $script:ComposeArgs
    & $script:DockerExe --context desktop-linux compose @base @Command | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose no completó el paso $($Command[0]). Revisa los mensajes anteriores y vuelve a intentar." }
}

function Get-RootStatus {
    $ErrorActionPreference = 'Continue'
    $base = $script:ComposeArgs
    $cli = $script:RootCommand
    $output = & $script:DockerExe --context desktop-linux compose @base @cli --status 2>$null
    if ($LASTEXITCODE -ne 0) { return 'UNAVAILABLE' }
    if ($output -contains 'ROOT_PRESENT') { return 'ROOT_PRESENT' }
    if ($output -contains 'ROOT_REQUIRED') { return 'ROOT_REQUIRED' }
    throw 'El servidor devolvió un estado de cuenta maestra desconocido.'
}

function Read-Secret([string]$Label) {
    $secret = Read-Host $Label -AsSecureString
    $buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer) }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer)
        $secret.Dispose()
    }
}

function New-MasterAccount {
    Write-Host 'Configura la cuenta maestra. Apodo: root.'
    do {
        $firstName = (Read-Host 'Nombre').Trim()
        $lastName = (Read-Host 'Apellidos').Trim()
        $email = (Read-Host 'Correo electrónico').Trim()
        $valid = $firstName -and $firstName.Length -le 80 -and $lastName -and $lastName.Length -le 120 -and
            ($firstName + $lastName) -notmatch '[\x00-\x1f\x7f]' -and $email.Length -le 254 -and
            $email -match '^[^\s@]+@[^\s@]+\.[^\s@]+$'
        if (!$valid) { Write-Host 'Escribe el nombre, los apellidos y un correo válido.' }
    } while (!$valid)
    do {
        $password = Read-Secret 'Contraseña (mínimo 12 caracteres)'
        $confirm = Read-Secret 'Confirma la contraseña'
        $valid = $password.Length -ge 12 -and [Text.Encoding]::UTF8.GetByteCount($password) -le 72 -and $password -ceq $confirm
        $confirm = $null
        if (!$valid) { Write-Host 'Las contraseñas deben coincidir y respetar el mínimo de 12 caracteres y el máximo de 72 bytes.' }
    } while (!$valid)
    $ErrorActionPreference = 'Continue'
    $base = $script:ComposeArgs
    $cli = $script:RootCommand
    try {
        $request = @{ email = $email; firstName = $firstName; lastName = $lastName; password = $password } | ConvertTo-Json -Compress
        $request | & $script:DockerExe --context desktop-linux compose @base @cli | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'No se completó la creación de root. Ejecuta de nuevo el instalador para continuar.' }
    } finally { $password = $null; $request = $null }
}

function Install-Server {
    $actor = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    if (!$actor.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Ejecuta el instalador como administrador de Windows.' }
    $context = Join-Path $PSScriptRoot 'context'
    $version = (Get-Content -LiteralPath (Join-Path $context 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
    $baseFile = Join-Path $context 'docker-compose.yml'
    $lanFile = Join-Path $context 'docker\docker-compose.lan.yml'
    if (!(Test-Path -LiteralPath $baseFile -PathType Leaf) -or !(Test-Path -LiteralPath $lanFile -PathType Leaf)) {
        throw 'El instalador no incluye los archivos del servidor.'
    }

    Initialize-Docker
    $public = Join-Path $env:ProgramData 'Happy Casino'
    $private = Join-Path $public 'Servidor'
    $tls = Join-Path $private 'tls'
    Set-InstallDirectory $public -Public
    Set-InstallDirectory $private
    Set-InstallDirectory $tls
    $versionFile = Join-Path $private 'installed.version'
    Assert-InstallFile $versionFile
    $settingsFile = Join-Path $private 'server.env'
    Assert-InstallFile $settingsFile
    $settings = @{}
    if (Test-Path -LiteralPath $settingsFile) {
        foreach ($line in Get-Content -LiteralPath $settingsFile) {
            $parts = $line.Split('=', 2)
            if ($parts.Length -ne 2 -or $settings.ContainsKey($parts[0])) { throw 'La configuración del servidor requiere revisión.' }
            $settings[$parts[0]] = $parts[1]
        }
    }
    $ip = Read-ServerAddress $settings
    if (!$settings.Count) {
        $settings = @{
            POSTGRES_DB = 'happy_casino'
            POSTGRES_SCHEMA = 'public'
            POSTGRES_USER = 'happy_casino_owner'
            POSTGRES_PASSWORD = (New-InstallSecret)
            APP_DATABASE_USER = 'happy_casino_app'
            APP_DATABASE_PASSWORD = (New-InstallSecret)
            JWT_SECRET = (New-InstallSecret) + (New-InstallSecret)
            BACKEND_IMAGE = 'happy-casino-lan-backend:local'
            BACKEND_TOOLS_IMAGE = 'happy-casino-lan-tools:local'
            HC_SERVER_IP = $ip
            HC_HTTPS_PORT = '8443'
            HC_TLS_DIR = "'" + $tls.Replace('\', '/') + "'"
            HC_TLS_PASSPHRASE = (New-InstallSecret)
        }
        $contents = ($settings.GetEnumerator() | Sort-Object Key | ForEach-Object { "$($_.Key)=$($_.Value)" }) -join [Environment]::NewLine
        Write-InstallFile $settingsFile ($contents + [Environment]::NewLine)
    }
    if ($settings.HC_HTTPS_PORT -ne '8443' -or $settings.HC_TLS_PASSPHRASE -notmatch '^[0-9a-f]{64}$') {
        throw 'La configuración HTTPS instalada requiere revisión.'
    }
    $identity = Get-ServerCertificate -IP $ip -Directory $tls -Passphrase $settings.HC_TLS_PASSPHRASE
    foreach ($name in @($settings.Keys) + @('INIT_EMPTY_DATABASE', 'COMPOSE_PROFILES', 'COMPOSE_ENV_FILES')) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }

    $script:ComposeArgs = @('--project-name', 'happy-casino-lan', '--project-directory', $context, '--env-file', $settingsFile, '-f', $baseFile, '-f', $lanFile)
    $script:RootCommand = @('run', '--rm', '--no-deps', '-T', '--entrypoint', 'node', 'api', 'server/container/bootstrap-root.cjs')
    Invoke-Compose @('config', '--quiet')
    Write-Host 'Descargando las dependencias y preparando las imágenes del servidor.'
    Invoke-Compose @('--profile', 'bootstrap', 'build', 'api', 'initialize')
    Invoke-Compose @('up', '-d', '--wait', '--wait-timeout', '120', 'postgres')
    $status = Get-RootStatus
    if ($status -eq 'ROOT_PRESENT') {
        Write-Host 'Verificando una copia de la base existente antes de actualizar la API.'
        $env:PATH = (Split-Path -Parent $script:DockerExe) + ';' + $env:PATH
        & (Join-Path $PSScriptRoot 'Maintenance.ps1') -Action Backup
    }
    if ($status -eq 'UNAVAILABLE') {
        Write-Host 'Comprobando que la base sea nueva y creando únicamente el esquema.'
        Invoke-Compose @('--profile', 'bootstrap', 'run', '--rm', '--no-deps', '-T', '-e', 'INIT_EMPTY_DATABASE=CONFIRM_EMPTY_DATABASE_ONLY', 'initialize')
        $status = Get-RootStatus
    }
    if ($status -eq 'ROOT_REQUIRED') { New-MasterAccount; $status = Get-RootStatus }
    if ($status -ne 'ROOT_PRESENT') { throw 'La cuenta maestra no está disponible.' }

    Invoke-Compose @('up', '-d', '--no-build', '--wait', '--wait-timeout', '120', 'api')
    if (!(Get-NetFirewallRule -Name 'HappyCasino-Lan-Https' -ErrorAction SilentlyContinue)) {
        $firewall = @{
            Name = 'HappyCasino-Lan-Https'
            DisplayName = 'Happy Casino (servidor HTTPS local)'
            Direction = 'Inbound'
            Action = 'Allow'
            Protocol = 'TCP'
            LocalAddress = $ip
            LocalPort = 8443
            RemoteAddress = 'LocalSubnet'
            Profile = @('Private', 'Domain')
        }
        New-NetFirewallRule @firewall | Out-Null
    }

    $certificate = Join-Path $public 'HappyCasino.cer'
    $publicCert = [Security.Cryptography.X509Certificates.X509Certificate2]::new((Join-Path $tls 'server.pem'))
    try { Write-InstallFile $certificate $publicCert.RawData }
    finally { $publicCert.Dispose() }
    if ($identity.DnsName) {
        $launcher = Join-Path $public 'Abrir-Caja.cmd'
        Write-InstallFile $launcher (New-EdgeLauncher $identity.DnsName $ip)
        Write-Host "Caja: https://$($identity.DnsName):8443/kiosk"
        Write-Host "Copia $launcher a shell:startup de la cuenta de cada caja para abrir Edge a pantalla completa."
        Write-Host "Para usar el nombre fuera del acceso de Edge, configura $($identity.DnsName) en la red local con IP $ip."
    }
    Write-InstallFile $versionFile $version
    Write-Host "Happy Casino $version"
    Write-Host "Cliente: https://$($ip):8443/"
    Write-Host "Administración: https://$($ip):8443/owner/"
    Write-Host "Certificado público para los navegadores: $certificate"
    Write-Host "Huella SHA-256: $($identity.Pin)"
}

$mutex = [Threading.Mutex]::new($false, 'Global\HappyCasinoLanSetup')
$owned = $false
$exitCode = 0
try {
    try { $owned = $mutex.WaitOne(0) }
    catch [Threading.AbandonedMutexException] { $owned = $true }
    if (!$owned) { throw 'La preparación de otro servidor Happy Casino está en curso.' }
    Install-Server
    [void](Read-Host 'Pulsa Intro para terminar')
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    [void](Read-Host 'Pulsa Intro para volver al instalador')
    $exitCode = 1
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
exit $exitCode
