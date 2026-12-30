// Tiến trình Electron ẩn để render bàn tay ảo. Gọi qua render.mjs hoặc fixtures.mjs.
const { app, BrowserWindow, protocol, net, ipcMain } = require('electron');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');

const HARNESS = path.join(__dirname, '..');
const APP = path.join(HARNESS, '..', 'app');
const ROUTES = {
  '/three/': path.join(HARNESS, 'node_modules/three/'),
  '/assets/': path.join(HARNESS, 'node_modules/@webxr-input-profiles/assets/dist/profiles/generic-hand/'),
  '/mediapipe/': path.join(APP, 'node_modules/@mediapipe/tasks-vision/'),
  '/models/': path.join(APP, 'resources/models/'),
  '/': __dirname + '/',
};
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
app.whenReady().then(async () => {
  protocol.handle('app', ({ url }) => {
    const name = decodeURIComponent(new URL(url).pathname);
    const prefix = Object.keys(ROUTES).find((p) => name.startsWith(p));
    return net.fetch(pathToFileURL(ROUTES[prefix] + name.slice(prefix.length)).toString());
  });
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, nodeIntegration: true, contextIsolation: false, webSecurity: false } });
  win.webContents.on('console-message', (e) => { if (e.message.startsWith('>')) console.log(e.message.slice(1)); else if (e.level === 'error') console.error(e.message); });
  const files = {};
  ipcMain.handle('append', (_, file, data) => { files[file] ??= fs.openSync(file, 'w'); fs.writeSync(files[file], Buffer.from(data)); });
  ipcMain.on('done', (_, code) => app.exit(code));
  await win.loadURL('app://rig/page.html');
});
