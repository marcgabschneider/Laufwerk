// Laufwerk as a desktop app: starts the Laufwerk server in the background and shows it in its own window.
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs'), net = require('net'), path = require('path');

const SERVER = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'server');
const HOME = app.getPath('userData');               // macOS: ~/Library/Application Support/Laufwerk
const SETTINGS = path.join(HOME, 'einstellungen.env'), LOG = path.join(HOME, 'laufwerk.log');
let win = null, server = null, url = '', quitting = false;

// optional file with the values of web/.env.example; the AI is chosen in the window (web/lib/ki.ts)
const settings = () => { try { return require('util').parseEnv(fs.readFileSync(SETTINGS, 'utf8')); } catch { return {}; } };
const dataDir = () => path.resolve(HOME, settings().LAUFWERK_DATA_DIR || 'daten');

// ------------------------------------------------------------ server
const freePort = () => new Promise((res, rej) => { const s = net.createServer().once('error', rej).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
async function startServer() {
  const port = await freePort(), log = fs.openSync(LOG, 'w', 0o600);
  const env = { ...process.env, ...settings(), NODE_ENV: 'production', ELECTRON_RUN_AS_NODE: '1', PORT: String(port), HOSTNAME: '127.0.0.1', LAUFWERK_DATA_DIR: dataDir() };
  const p = server = spawn(process.execPath, [path.join(SERVER, 'server.js')], { cwd: SERVER, env, stdio: ['ignore', log, log], windowsHide: true });
  fs.closeSync(log);
  let ended = false; p.on('exit', () => { ended = true; if (server === p && !quitting && url) fail('Der Laufwerk-Server wurde unerwartet beendet.'); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150 && !ended; i++) {
    try { await fetch(base + '/', { signal: AbortSignal.timeout(5000) }); url = base; return; } catch { await new Promise(r => setTimeout(r, 200)); }
  }
  throw new Error('Der Laufwerk-Server startet nicht.');
}
function stopServer() { const p = server; server = null; url = ''; if (p) p.kill(); }
function fail(msg) { quitting = true; dialog.showErrorBox('Laufwerk', `${msg}\n\nProtokoll: ${LOG}`); app.quit(); }

// ------------------------------------------------------------ window and menu
const outside = u => { if (/^https?:/.test(u)) shell.openExternal(u); };
function openWindow() {
  win = new BrowserWindow({ width: 1440, height: 920, minWidth: 380, minHeight: 500, title: 'Laufwerk', backgroundColor: '#F1F3F0',
    icon: app.isPackaged ? undefined : path.join(__dirname, 'build/icon.png') }); // the built app carries its icon itself
  win.on('page-title-updated', e => e.preventDefault());
  win.on('closed', () => { win = null; });
  // links to other websites open in the browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url: u }) => { outside(u); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (new URL(u).origin !== url) { e.preventDefault(); outside(u); } });
  win.loadURL(url);
}
function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Laufwerk', submenu: [{ role: 'about', label: 'Über Laufwerk' }, { type: 'separator' }, { label: 'Datenordner zeigen', click: () => shell.openPath(dataDir()) }, { type: 'separator' },
      ...(process.platform === 'darwin' ? [{ role: 'hide', label: 'Laufwerk ausblenden' }, { role: 'hideOthers', label: 'Andere ausblenden' }, { type: 'separator' }] : []), { role: 'quit', label: 'Laufwerk beenden' }] },
    { label: 'Bearbeiten', submenu: [{ role: 'undo', label: 'Widerrufen' }, { role: 'redo', label: 'Wiederholen' }, { type: 'separator' }, { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einsetzen' }, { role: 'selectAll', label: 'Alles auswählen' }] },
    { label: 'Darstellung', submenu: [{ role: 'reload', label: 'Neu laden' }, { type: 'separator' }, { role: 'zoomIn', label: 'Größer' }, { role: 'zoomOut', label: 'Kleiner' }, { role: 'resetZoom', label: 'Originalgröße' }, { role: 'togglefullscreen', label: 'Vollbild' }] }
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { quitting = true; stopServer(); });
  app.whenReady().then(async () => {
    buildMenu();
    fs.mkdirSync(dataDir(), { recursive: true });
    await startServer(); openWindow();
  }).catch(e => fail(e.message));
}
