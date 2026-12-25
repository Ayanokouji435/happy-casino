const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// Only ship the two web builds and the files required by the server Dockerfile.
const inputs = [
  '.dockerignore',
  'build/web/**/*',
  'docker-compose.yml',
  'docker/docker-compose.lan.yml',
  'package.json',
  'package-lock.json',
  'apps/client-app/package.json',
  'apps/owner-app/package.json',
  'packages/shared/package.json',
  'packages/shared/src/**/*',
  'packages/ui/package.json',
  'tools/node-gyp-tar/package.json',
  'tools/node-gyp-tar/index.cjs',
  'server/Dockerfile',
  'server/package.json',
  'server/nest-cli.json',
  'server/tsconfig.json',
  'server/tsconfig.container.json',
  'server/src/**/*',
  'server/scripts/**/*.cjs',
  'server/container/**/*.cjs',
  'server/prisma/schema.prisma',
  'server/prisma/phase2-constraints.sql',
];

function build() {
  const commands = [];
  for (const pattern of inputs) {
    const files = fs.globSync(pattern).filter(file => fs.statSync(file).isFile());
    if (!files.length) throw new Error('Missing installer input: ' + pattern);
    for (const file of files) {
      commands.push('SetOutPath "$INSTDIR\\context\\' + path.dirname(file) + '"',
        'File "' + path.resolve(file).replaceAll('$', '$$') + '"');
    }
  }
  const compiler = process.env.MAKENSIS || 'makensis.exe';
  fs.mkdirSync('release', { recursive: true });
  execFileSync(compiler, ['/V2', '/INPUTCHARSET', 'UTF8', '-'], {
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
        File "tools\\windows-server\\Maintenance.ps1"
        File "tools\\windows-server\\Update-Server.ps1"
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

build();
