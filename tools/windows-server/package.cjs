// Use the same allowlist and NSIS compiler as the optional Owner installer.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { getMakeNsisPath } = require('app-builder-lib/out/toolsets/windows');
const JSON5 = require('json5');

async function build() {
  const config = JSON5.parse(fs.readFileSync('apps/owner-app/electron-builder.json5', 'utf8'));
  const { filter } = config.extraResources.find(entry => entry.to === 'server-setup/context');
  const commands = [];
  for (const pattern of filter) {
    const files = fs.globSync(pattern).filter(file => fs.statSync(file).isFile());
    if (!files.length) throw new Error('Missing installer input: ' + pattern);
    for (const file of files) {
      commands.push('SetOutPath "$INSTDIR\\context\\' + path.dirname(file) + '"',
        'File "' + path.resolve(file).replaceAll('$', '$$') + '"');
    }
  }
  const compiler = await getMakeNsisPath('0.0.0');
  fs.mkdirSync('release', { recursive: true });
  execFileSync(compiler.path, ['/V2', '/INPUTCHARSET', 'UTF8', '-'], {
    env: { ...process.env, ...compiler.env },
    stdio: ['pipe', 'inherit', 'inherit'],
    input: `
      Unicode true
      Name "Happy Casino Servidor"
      OutFile "release\\HappyCasino-Server-Setup-${require('../../package.json').version}.exe"
      InstallDir "$PROGRAMFILES64\\Happy Casino Servidor"
      RequestExecutionLevel admin
      Page instfiles
      Section
        SetOutPath "$INSTDIR"
        File "tools\\windows-server\\Install-Server.ps1"
        ${commands.join('\n')}
        SetOutPath "$INSTDIR"
        ExecWait '"$SYSDIR\\WindowsPowerShell\\v1.0\\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\\Install-Server.ps1"' $0
        StrCmp $0 "0" done
        SetErrorLevel 1
        Abort "Instalación pendiente. Vuelve a ejecutar el instalador para continuar."
        done:
      SectionEnd
    `,
  });
}

build().catch(error => { console.error(error); process.exitCode = 1; });
