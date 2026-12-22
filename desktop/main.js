// Laufwerk as a desktop app: starts the Laufwerk server in the background and shows it in its own window.
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs'), net = require('net'), path = require('path');
const { TOOLS, searchPath, toolPath, ready, install, login, manual } = require('./einrichten');

const SERVER = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'server');
const HOME = app.getPath('userData');               // macOS: ~/Library/Application Support/Laufwerk
const SETTINGS = path.join(HOME, 'einstellungen.env'), LOG = path.join(HOME, 'laufwerk.log');
let win = null, server = null, url = '', quitting = false, settingUp = false;

// ------------------------------------------------------------ settings
const settings = () => { try { return require('util').parseEnv(fs.readFileSync(SETTINGS, 'utf8')); } catch { return {}; } };
const dataDir = () => path.resolve(HOME, settings().LAUFWERK_DATA_DIR || 'daten');
function setSettings(values) {
  let t = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS, 'utf8') : fs.readFileSync(path.join(SERVER, 'vorlage.env'), 'utf8').replace(/^# -+ Daten\r?\n[^]*?(?=^# -+)/m, '');
  for (const [k, v] of Object.entries(values)) t = new RegExp(`^${k}=`, 'm').test(t) ? t.replace(new RegExp(`^${k}=.*`, 'm'), () => `${k}=${v}`) : `${t}\n${k}=${v}\n`;
  fs.writeFileSync(SETTINGS, t, { mode: 0o600 });
}

// ------------------------------------------------------------ AI
/** Selects a subscription; installs the tool behind it and signs in when needed */
async function useAi(style) {
  const t = TOOLS[style], own = settings()[t.own];
  setSettings({ LLM_API_STYLE: style, LLM_BASE_URL: '', LLM_API_KEY: '', LLM_MODEL: t.model });
  if (await ready(style, own)) return;
  const missing = !toolPath(style, own);
  const { response } = await dialog.showMessageBox({ type: 'question', buttons: ['Jetzt einrichten', 'Später'], defaultId: 0, cancelId: 1, message: missing ? `${t.name} einrichten?` : `Bei ${t.name} anmelden?`,
    detail: `Für dein ${t.label} braucht Laufwerk das Programm ${t.name}.\n\n${missing ? `Laufwerk lädt das offizielle Installationsprogramm von ${t.site} und führt es aus. Danach öffnet` : 'Gleich öffnet'} sich die Anmeldeseite im Browser. Dein Passwort bekommt Laufwerk nicht.` });
  if (response !== 0) return;
  const stop = new AbortController(); settingUp = true;
  const w = new BrowserWindow({ width: 480, height: 290, resizable: false, minimizable: false, fullscreenable: false, title: `${t.name} einrichten`, autoHideMenuBar: true });
  w.on('page-title-updated', e => e.preventDefault()); w.on('closed', () => stop.abort());
  w.webContents.setWindowOpenHandler(({ url: u }) => { outside(u); return { action: 'deny' }; });
  const show = (title, detail, link = '') => w.isDestroyed() || w.webContents.executeJavaScript(`t.textContent=${JSON.stringify(title)};d.textContent=${JSON.stringify(detail)};l.hidden=!(a.href=${JSON.stringify(link)});0`).catch(() => {});
  try {
    await w.loadFile(path.join(__dirname, 'einrichten.html'));
    if (missing) { show(`${t.name} wird installiert …`, 'Das kann einige Minuten dauern.'); await install(style, stop.signal); }
    const wait = u => show('Im Browser anmelden', `Melde dich dort mit deinem ${t.label} an und bestätige den Zugriff. Hier geht es dann von selbst weiter.`, u);
    wait(); await login(style, own, wait, stop.signal);
  } catch (e) {
    if (!stop.signal.aborted) await dialog.showMessageBox({ type: 'warning', message: `${t.name} ist noch nicht eingerichtet`, detail: `${e.message}\n\nVon Hand geht es im ${process.platform === 'win32' ? 'Programm „PowerShell“' : 'Programm „Terminal“'}:\n${manual(style).join('\n')}\n\nNoch einmal versuchen: Menü „KI“ → ${t.label}` });
  } finally { if (!w.isDestroyed()) w.destroy(); settingUp = false; }
}
async function firstStart() {
  const { response } = await dialog.showMessageBox({ type: 'question', message: 'Welche KI soll dein Coach nutzen?', detail: 'Das kannst du später im Menü „KI“ ändern.', buttons: ['Claude-Abo', 'ChatGPT-Abo', 'API-Schlüssel oder lokales Modell', 'Später'], defaultId: 0, cancelId: 3 });
  if (response === 0) await useAi('claude-cli');
  else if (response === 1) await useAi('codex-cli');
  else setSettings({ LLM_API_STYLE: 'openai', LLM_MODEL: '' });
  if (response === 2) editSettings();
}
function editSettings() {
  if (!fs.existsSync(SETTINGS)) setSettings({});
  if (process.platform === 'darwin') spawn('open', ['-t', SETTINGS]); else shell.openPath(SETTINGS);
  dialog.showMessageBox({ type: 'info', message: 'Einstellungsdatei geöffnet', detail: 'Trage dort Anbieter, Schlüssel und Modell ein und speichere die Datei. Wähle danach im Menü „KI“ den Punkt „Einstellungen neu laden“.' });
}

// ------------------------------------------------------------ server
const freePort = () => new Promise((res, rej) => { const s = net.createServer().once('error', rej).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
async function startServer() {
  const port = await freePort(), own = settings(), log = fs.openSync(LOG, 'w', 0o600);
  const env = { ...process.env, ...own, PATH: searchPath(), NODE_ENV: 'production', ELECTRON_RUN_AS_NODE: '1', PORT: String(port), HOSTNAME: '127.0.0.1', LAUFWERK_DATA_DIR: dataDir() };
  for (const [style, t] of Object.entries(TOOLS)) { const f = toolPath(style, own[t.own]); if (f) env[t.own] = f; else delete env[t.own]; }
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
async function restart() { stopServer(); try { await startServer(); } catch (e) { return fail(e.message); } buildMenu(); if (win) win.loadURL(url); else openWindow(); }
function fail(msg) { quitting = true; dialog.showErrorBox('Laufwerk', `${msg}\n\nProtokoll: ${LOG}`); app.quit(); }

// ------------------------------------------------------------ window and menu
const outside = u => { if (/^https?:/.test(u)) shell.openExternal(u); };
function openWindow() {
  win = new BrowserWindow({ width: 1440, height: 920, minWidth: 380, minHeight: 500, title: 'Laufwerk', backgroundColor: '#F1F3F0' });
  win.on('page-title-updated', e => e.preventDefault());
  win.on('closed', () => { win = null; });
  // links to other websites open in the browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url: u }) => { outside(u); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, u) => { if (new URL(u).origin !== url) { e.preventDefault(); outside(u); } });
  win.loadURL(url);
}
function buildMenu() {
  const style = settings().LLM_API_STYLE;
  const pick = s => ({ label: TOOLS[s].label, type: 'radio', checked: style === s, click: async () => { await useAi(s); restart(); } });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Laufwerk', submenu: [{ role: 'about', label: 'Über Laufwerk' }, { type: 'separator' }, { label: 'Datenordner zeigen', click: () => shell.openPath(dataDir()) }, { type: 'separator' },
      ...(process.platform === 'darwin' ? [{ role: 'hide', label: 'Laufwerk ausblenden' }, { role: 'hideOthers', label: 'Andere ausblenden' }, { type: 'separator' }] : []), { role: 'quit', label: 'Laufwerk beenden' }] },
    { label: 'Bearbeiten', submenu: [{ role: 'undo', label: 'Widerrufen' }, { role: 'redo', label: 'Wiederholen' }, { type: 'separator' }, { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einsetzen' }, { role: 'selectAll', label: 'Alles auswählen' }] },
    { label: 'KI', submenu: [pick('claude-cli'), pick('codex-cli'), { label: 'API-Schlüssel oder lokales Modell', type: 'radio', checked: !TOOLS[style], click: () => { editSettings(); buildMenu(); } }, { type: 'separator' }, { label: 'Einstellungen neu laden', click: restart }] },
    { label: 'Darstellung', submenu: [{ role: 'reload', label: 'Neu laden' }, { type: 'separator' }, { role: 'zoomIn', label: 'Größer' }, { role: 'zoomOut', label: 'Kleiner' }, { role: 'resetZoom', label: 'Originalgröße' }, { role: 'togglefullscreen', label: 'Vollbild' }] }
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => { if (!settingUp) app.quit(); });
  app.on('before-quit', () => { quitting = true; stopServer(); });
  app.whenReady().then(async () => {
    buildMenu();
    if (!fs.existsSync(SETTINGS)) await firstStart();
    fs.mkdirSync(dataDir(), { recursive: true });
    await startServer(); buildMenu(); openWindow();
  }).catch(e => fail(e.message));
}
