// Laufwerk as a desktop app: starts the Laufwerk server in the background and shows it in its own window.
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), net = require('net'), os = require('os'), path = require('path');

const SERVER = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'server');
const HOME = app.getPath('userData');               // macOS: ~/Library/Application Support/Laufwerk
const SETTINGS = path.join(HOME, 'einstellungen.env'), DATA = path.join(HOME, 'daten'), LOG = path.join(HOME, 'laufwerk.log');
let win = null, server = null, url = '', quitting = false;

// ------------------------------------------------------------ settings
const settings = () => { try { return require('util').parseEnv(fs.readFileSync(SETTINGS, 'utf8')); } catch { return {}; } };
function setSettings(values) {
  // the data folder is fixed in the app
  let t = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS, 'utf8') : fs.readFileSync(path.join(SERVER, 'vorlage.env'), 'utf8').replace(/^# -+ Daten\r?\n[^]*?(?=^# -+)/m, '');
  for (const [k, v] of Object.entries(values)) t = new RegExp(`^${k}=`, 'm').test(t) ? t.replace(new RegExp(`^${k}=.*`, 'm'), () => `${k}=${v}`) : `${t}\n${k}=${v}\n`;
  fs.writeFileSync(SETTINGS, t, { mode: 0o600 });
}

/** Apps started from the Finder do not know the PATH of the terminal, where claude and codex are installed */
let PATHS;
function searchPath() {
  if (PATHS) return PATHS;
  let fromShell = '';
  if (process.platform !== 'win32') {
    try { fromShell = (execFileSync(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "<<%s>>" "$PATH"'], { timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/<<(.*)>>/) || [])[1] || ''; } catch { /* fixed folders below */ }
  }
  const h = os.homedir();
  return PATHS = [...fromShell.split(path.delimiter), ...(process.env.PATH || '').split(path.delimiter), `${h}/.local/bin`, '/opt/homebrew/bin', '/usr/local/bin'].filter((d, i, a) => d && a.indexOf(d) === i).join(path.delimiter);
}
const find = name => searchPath().split(path.delimiter).map(d => path.join(d, process.platform === 'win32' ? name + '.exe' : name)).find(f => fs.existsSync(f)) || '';

const AIS = {
  'claude-cli': { label: 'Claude-Abo', set: { LLM_API_STYLE: 'claude-cli', LLM_BASE_URL: '', LLM_API_KEY: '', LLM_MODEL: 'sonnet' }, bin: 'claude', own: 'CLAUDE_BIN', install: 'curl -fsSL https://claude.ai/install.sh | bash', login: 'claude' },
  'codex-cli': { label: 'ChatGPT-Abo', set: { LLM_API_STYLE: 'codex-cli', LLM_BASE_URL: '', LLM_API_KEY: '', LLM_MODEL: '' }, bin: 'codex', own: 'CODEX_BIN', install: 'curl -fsSL https://chatgpt.com/codex/install.sh | sh', login: 'codex login' }
};
async function useAi(style) {
  const a = AIS[style];
  setSettings(a.set); PATHS = null;
  if (!settings()[a.own] && !find(a.bin)) {
    await dialog.showMessageBox({ type: 'info', message: `${a.label}: ein Schritt fehlt noch`, detail: `Öffne das Programm „Terminal“ und gib nacheinander ein:\n\n${a.install}\n${a.login}\n\nMelde dich dort an und starte Laufwerk danach neu.` });
  }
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
  const env = { ...process.env, PATH: searchPath(), ...own, NODE_ENV: 'production', ELECTRON_RUN_AS_NODE: '1', PORT: String(port), HOSTNAME: '127.0.0.1', LAUFWERK_DATA_DIR: DATA };
  if (!env.CLAUDE_BIN) { const f = find('claude'); if (f) env.CLAUDE_BIN = f; else delete env.CLAUDE_BIN; }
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
  const pick = s => ({ label: AIS[s].label, type: 'radio', checked: style === s, click: async () => { await useAi(s); restart(); } });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Laufwerk', submenu: [{ role: 'about', label: 'Über Laufwerk' }, { type: 'separator' }, { label: 'Datenordner zeigen', click: () => shell.openPath(DATA) }, { type: 'separator' },
      ...(process.platform === 'darwin' ? [{ role: 'hide', label: 'Laufwerk ausblenden' }, { role: 'hideOthers', label: 'Andere ausblenden' }, { type: 'separator' }] : []), { role: 'quit', label: 'Laufwerk beenden' }] },
    { label: 'Bearbeiten', submenu: [{ role: 'undo', label: 'Widerrufen' }, { role: 'redo', label: 'Wiederholen' }, { type: 'separator' }, { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einsetzen' }, { role: 'selectAll', label: 'Alles auswählen' }] },
    { label: 'KI', submenu: [pick('claude-cli'), pick('codex-cli'), { label: 'API-Schlüssel oder lokales Modell', type: 'radio', checked: !AIS[style], click: () => { editSettings(); buildMenu(); } }, { type: 'separator' }, { label: 'Einstellungen neu laden', click: restart }] },
    { label: 'Darstellung', submenu: [{ role: 'reload', label: 'Neu laden' }, { type: 'separator' }, { role: 'zoomIn', label: 'Größer' }, { role: 'zoomOut', label: 'Kleiner' }, { role: 'resetZoom', label: 'Originalgröße' }, { role: 'togglefullscreen', label: 'Vollbild' }] }
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { quitting = true; stopServer(); });
  app.whenReady().then(async () => {
    fs.mkdirSync(DATA, { recursive: true });
    buildMenu();
    if (!fs.existsSync(SETTINGS)) await firstStart();
    await startServer(); buildMenu(); openWindow();
  }).catch(e => fail(e.message));
}
