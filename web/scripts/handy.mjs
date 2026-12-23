// npm run handy: opens Laufwerk on this computer and for the own phone, over the private Tailscale network.
// Ends with Ctrl+C or when the window is closed; nothing stays reachable afterwards.
import { spawn, execFileSync } from 'child_process';
import fs from 'fs';
import { fileURLToPath } from 'url';
const root = fileURLToPath(new URL('../', import.meta.url));
const stop = msg => { console.error('\n' + msg + '\n'); process.exit(1); };
const bin = ['C:/Program Files/Tailscale/tailscale.exe', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'].find(f => fs.existsSync(f)) || 'tailscale';
let st; try { st = JSON.parse(execFileSync(bin, ['status', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { stop('Tailscale fehlt oder läuft nicht. Installieren: https://tailscale.com/download'); }
if (st.BackendState !== 'Running') stop('Tailscale ist nicht angemeldet. Bitte Tailscale öffnen und anmelden.');
const host = st.Self.DNSName.replace(/\.$/, ''), account = st.User[st.Self.UserID].LoginName;
if (await fetch('http://127.0.0.1:3000').then(() => true, () => false)) stop('Auf Port 3000 läuft schon etwas, vermutlich Laufwerk. Bitte zuerst beenden.');

const kids = [
  spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3000'], { cwd: root, stdio: 'inherit', env: { ...process.env, LAUFWERK_HANDY: `${host} ${account}` } }),
  spawn(bin, ['serve', '3000'], { stdio: 'inherit' }), // in the foreground: the access ends with this process
];
const end = () => { kids.forEach(k => k.kill()); process.exit(); };
kids.forEach(k => k.on('exit', end)); ['SIGINT', 'SIGTERM', 'SIGHUP'].forEach(s => process.on(s, end));
console.log(`\nAm Handy (Tailscale eingeschaltet):  https://${host}\nAn diesem Rechner:                   http://127.0.0.1:3000\n`);
