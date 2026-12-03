import { app, BrowserWindow, dialog, session } from 'electron';
import { installRendererContentSecurity } from '../../../../packages/shared/src/electron/content-security';
import { installPairedCertificateVerification, resolveElectronServerConfig } from '../../../../packages/shared/src/electron/server-pairing';
import path from 'node:path';
import {
  createApiTransportArgument,
  resolveDevRendererUrl,
} from '../../../../packages/shared/src/api/phase3-transport';

let apiTransportArgument: string | undefined;
let devRendererUrl: string | undefined;

function createWindow() {
  if (!apiTransportArgument) return;
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'Happy Casino Client',
    backgroundColor: '#0a0e27',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [apiTransportArgument],
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  if (devRendererUrl) {
    win.loadURL(devRendererUrl);
    win.webContents.openDevTools();
  } else {
    win.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
}

app.whenReady().then(() => {
  try {
    // app.isPackaged is authoritative; renderer/server NODE_ENV is never consulted.
    const { transport: config, pairing } = resolveElectronServerConfig();
    devRendererUrl = resolveDevRendererUrl(app.isPackaged, process.env.VITE_DEV_SERVER_URL);
    if (pairing) installPairedCertificateVerification(session.defaultSession, pairing);
    installRendererContentSecurity(session.defaultSession, {
      transport: config, rendererDirectory: path.join(__dirname, '../../dist'), devRendererUrl,
    });
    apiTransportArgument = createApiTransportArgument(config);
    createWindow();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'La configuración de la API no es válida';
    dialog.showErrorBox('Configuración segura de la API', message);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
