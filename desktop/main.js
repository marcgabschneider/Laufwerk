// Laufwerk as a desktop app: starts the Laufwerk server in the background and shows it in its own window.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { execFile, spawn } = require('child_process');
const crypto = require('crypto'), fs = require('fs'), net = require('net'), path = require('path');
const { Readable } = require('stream'), { pipeline } = require('stream/promises');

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
function fail(msg) { quitting = true; dialog.showErrorBox('Laufwerk', `${say(msg)}\n\n${say('Protokoll')}: ${LOG}`); app.quit(); }

// ------------------------------------------------------------ updates
// Own small updater: electron-updater needs a paid Apple certificate on the Mac. It takes the files that are on the release page anyway.
// There is only one release, always replaced; the last line of its text names the version (see .github/workflows).
const RELEASE = process.env.LAUFWERK_UPDATE_URL || 'https://api.github.com/repos/marcgabschneider/Laufwerk/releases/latest'; // variable: for tests
const MAC = process.platform === 'darwin';
let update = null, installing = false;

async function checkUpdate() {
  const r = await fetch(RELEASE, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r || !r.ok) throw new Error('GitHub ist gerade nicht erreichbar.');
  const j = await r.json(), version = (/\bVersion (\d+(?:\.\d+)+)\s*$/.exec(j.body || '') || [])[1] || '', name = `Laufwerk-${MAC ? 'mac' : 'win'}-${process.arch}.${MAC ? 'dmg' : 'exe'}`;
  const newer = version && version.localeCompare(app.getVersion(), 'en', { numeric: true }) > 0;
  const file = newer && (j.assets || []).find(a => a.name === name);
  if (!installing) update = file ? { version, name, url: file.browser_download_url, size: file.size, sha256: (/^sha256:([0-9a-f]{64})$/.exec(file.digest || '') || [])[1] } : null;
  return { current: app.getVersion(), version: update && update.version };
}
async function installUpdate(progress) {
  if (!update || installing) throw new Error('Kein Update bereit.');
  installing = true;
  try {
    const { url: from, name, size, sha256 } = update, dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'laufwerk-update-')), file = path.join(dir, name);
    const hash = crypto.createHash('sha256'); let got = 0, shown = -1;
    const r = await fetch(from).catch(() => null); if (!r || !r.ok) throw new Error('Das Update lässt sich nicht laden.');
    await pipeline(Readable.fromWeb(r.body), async function* (parts) {
      for await (const p of parts) { hash.update(p); got += p.length; const n = Math.min(100, Math.floor(got / size * 100)); if (n !== shown) progress(shown = n); yield p; }
    }, fs.createWriteStream(file)).catch(() => { throw new Error('Der Download wurde unterbrochen.'); });
    if (!sha256 || hash.digest('hex') !== sha256) { fs.rmSync(dir, { recursive: true, force: true }); throw new Error('Die geladene Datei ist nicht in Ordnung, es wurde nichts installiert.'); }
    if (!app.isPackaged) throw new Error('Aktualisieren geht nur in der installierten App.');
    if (MAC) await replaceMac(file, dir);
    else await start(file, ['--updated', '/S', '--force-run']); // the installer waits for the end of the app and opens it again
    app.quit();
  } finally { installing = false; }
}
const run = (cmd, ...args) => new Promise((res, rej) => execFile(cmd, args, e => e ? rej(e) : res()));
const start = (cmd, args) => new Promise((res, rej) => { const p = spawn(cmd, args, { detached: true, stdio: 'ignore' }); p.once('error', rej); p.once('spawn', () => { p.unref(); res(); }); });
/** Copies the new app next to the old one; they change places when the old one has ended. If macOS forbids it, the DMG opens instead */
async function replaceMac(file, dir) {
  const old = path.resolve(process.execPath, '../../..'), mnt = path.join(dir, 'dmg');
  if (/\/AppTranslocation\/|^\/Volumes\//.test(old)) throw new Error('Zieh Laufwerk zuerst in den Ordner „Programme“ und öffne es von dort.');
  fs.mkdirSync(mnt);
  await run('hdiutil', 'attach', '-nobrowse', '-readonly', '-mountpoint', mnt, file);
  const ok = await run('rm', '-rf', old + '.neu').then(() => run('ditto', path.join(mnt, 'Laufwerk.app'), old + '.neu')).then(() => run('codesign', '--verify', '--deep', '--strict', old + '.neu')).then(() => true, () => false);
  await run('hdiutil', 'detach', mnt).catch(() => {});
  if (!ok) { shell.openPath(file); throw new Error('Laufwerk darf sich hier nicht selbst ersetzen. Beende es und zieh die neue Version aus dem geöffneten Fenster in „Programme“.'); }
  await start('/bin/sh', ['-c', `while kill -0 "$1" 2>/dev/null; do sleep 0.2; done
    rm -rf "$2.alt"
    if mv "$2" "$2.alt" && mv "$2.neu" "$2"; then :; else [ -d "$2" ] || mv "$2.alt" "$2"; open "$3"; fi
    [ -d "$2" ] && rm -rf "$2.alt" "$2.neu"
    open "$2"`, 'laufwerk-update', String(process.pid), old, file]);
}
// only the page of Laufwerk itself may ask; errors go back as text
const answer = (name, fn) => ipcMain.handle(name, async e => {
  if (!url || new URL(e.senderFrame.url).origin !== url) return { error: 'Nicht erlaubt.' };
  try { return await fn(e) || {}; } catch (x) { return { error: x.message }; }
});
answer('update-check', checkUpdate);
answer('update-install', e => installUpdate(n => { if (!e.sender.isDestroyed()) e.sender.send('update-progress', n); }));

// ------------------------------------------------------------ window and menu
// Language: that of the system until the page has loaded, then that of the page (settings, see web/lib/lang.ts)
let english = false;
const EN = { 'Der Laufwerk-Server wurde unerwartet beendet.': 'The Laufwerk server has stopped unexpectedly.', 'Der Laufwerk-Server startet nicht.': 'The Laufwerk server does not start.', 'Protokoll': 'Log',
  'Über Laufwerk': 'About Laufwerk', 'Datenordner zeigen': 'Show data folder', 'Laufwerk ausblenden': 'Hide Laufwerk', 'Andere ausblenden': 'Hide others', 'Laufwerk beenden': 'Quit Laufwerk',
  'Bearbeiten': 'Edit', 'Widerrufen': 'Undo', 'Wiederholen': 'Redo', 'Ausschneiden': 'Cut', 'Kopieren': 'Copy', 'Einsetzen': 'Paste', 'Alles auswählen': 'Select all',
  'Darstellung': 'View', 'Neu laden': 'Reload', 'Größer': 'Zoom in', 'Kleiner': 'Zoom out', 'Originalgröße': 'Actual size', 'Vollbild': 'Full screen' };
const say = s => english && EN[s] || s;
const outside = u => { if (/^https?:/.test(u)) shell.openExternal(u); };
function openWindow() {
  win = new BrowserWindow({ width: 1440, height: 920, minWidth: 380, minHeight: 500, title: 'Laufwerk', backgroundColor: '#F1F3F0', webPreferences: { preload: path.join(__dirname, 'preload.js') },
    icon: app.isPackaged ? undefined : path.join(__dirname, 'build/icon.png') }); // the built app carries its icon itself
  win.on('page-title-updated', e => e.preventDefault());
  win.on('closed', () => { win = null; });
  // links to other websites open in the browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url: u }) => { outside(u); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (new URL(u).origin !== url) { e.preventDefault(); outside(u); } });
  win.webContents.on('did-finish-load', async () => { const l = await win.webContents.executeJavaScript('document.documentElement.lang').catch(() => ''); if (l && (l === 'en') !== english) { english = !english; buildMenu(); } });
  win.loadURL(url);
}
function buildMenu() {
  const local = l => l.map(x => ({ ...x, ...(x.label && { label: say(x.label) }), ...(x.submenu && { submenu: local(x.submenu) }) }));
  Menu.setApplicationMenu(Menu.buildFromTemplate(local([
    { label: 'Laufwerk', submenu: [{ role: 'about', label: 'Über Laufwerk' }, { type: 'separator' }, { label: 'Datenordner zeigen', click: () => shell.openPath(dataDir()) }, { type: 'separator' },
      ...(process.platform === 'darwin' ? [{ role: 'hide', label: 'Laufwerk ausblenden' }, { role: 'hideOthers', label: 'Andere ausblenden' }, { type: 'separator' }] : []), { role: 'quit', label: 'Laufwerk beenden' }] },
    { label: 'Bearbeiten', submenu: [{ role: 'undo', label: 'Widerrufen' }, { role: 'redo', label: 'Wiederholen' }, { type: 'separator' }, { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einsetzen' }, { role: 'selectAll', label: 'Alles auswählen' }] },
    { label: 'Darstellung', submenu: [{ role: 'reload', label: 'Neu laden' }, { type: 'separator' }, { role: 'zoomIn', label: 'Größer' }, { role: 'zoomOut', label: 'Kleiner' }, { role: 'resetZoom', label: 'Originalgröße' }, { role: 'togglefullscreen', label: 'Vollbild' }] }
  ])));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { quitting = true; stopServer(); });
  app.whenReady().then(async () => {
    english = !/^de\b/i.test(app.getPreferredSystemLanguages()[0] || app.getLocale()); buildMenu();
    fs.mkdirSync(dataDir(), { recursive: true });
    await startServer(); openWindow();
  }).catch(e => fail(e.message));
}
