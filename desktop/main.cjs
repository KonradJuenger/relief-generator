const { app, BrowserWindow, dialog, ipcMain, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');

const dist = path.resolve(__dirname, '../dist');
const index = 'stratum://editor/index.html';
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'stratum',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
let window;

function openWindow() {
  window = new BrowserWindow({
    width: 1370,
    height: 900,
    minWidth: 820,
    minHeight: 610,
    title: 'Relief editor',
    backgroundColor: '#f6f6f4',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'https://gemini.google.com/') void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.loadURL(index);
}

app.whenReady().then(() => {
  protocol.handle('stratum', (request) => {
    const url = new URL(request.url);
    const asset = path.resolve(dist, '.' + decodeURIComponent(url.pathname));
    if (url.host !== 'editor' || !asset.startsWith(dist + path.sep))
      return new Response(null, { status: 404 });
    return net.fetch(pathToFileURL(asset).href);
  });
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  ipcMain.handle('save-stl', async (event, name, bytes) => {
    if (event.senderFrame?.url !== index || !(bytes instanceof Uint8Array)) {
      throw new Error('Invalid STL export.');
    }
    const stem =
      String(name)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 100) || 'relief';
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      defaultPath: stem + '.stl',
      filters: [{ name: 'Binary STL', extensions: ['stl'] }],
    });
    if (canceled) return false;
    await fs.writeFile(filePath, bytes);
    return true;
  });
  openWindow();
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) openWindow();
  });
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
