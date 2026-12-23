// Lets an installed app update itself from a fake GitHub release, for real: download, replace, restart.
// node test/update.mjs <binary of the installed app> <new .exe or .dmg>
import { execFileSync, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
const [bin, pkg] = process.argv.slice(2).map(p => path.resolve(p)), MAC = process.platform === 'darwin', PORT = 9445, sleep = ms => new Promise(r => setTimeout(r, ms));
const data = fs.readFileSync(pkg), asar = MAC ? path.join(bin, '../../Resources/app.asar') : path.join(bin, '../resources/app.asar');
const github = http.createServer((req, res) => {
  if (req.url === '/datei') return res.end(data);
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ body: 'Text\n\nStand 1.1.2099 · Version 99.0.0\n', assets: [{ name: `Laufwerk-${MAC ? 'mac' : 'win'}-${process.arch}.${MAC ? 'dmg' : 'exe'}`, size: data.length, digest: 'sha256:' + crypto.createHash('sha256').update(data).digest('hex'), browser_download_url: `http://${req.headers.host}/datei` }] }));
}).listen(0, '127.0.0.1');
await new Promise(r => github.on('listening', r));
const state = () => { try { const s = fs.statSync(asar); return `${s.ino} ${s.ctimeMs}`; } catch { return ''; } };
const processes = () => { try { return MAC ? execFileSync('pgrep', ['-f', bin]).toString().trim().split('\n').map(Number) : execFileSync('tasklist', ['/FO', 'CSV', '/NH', '/FI', `IMAGENAME eq ${path.basename(bin)}`]).toString().split('\n').map(l => Number(l.split('","')[1])).filter(Boolean); } catch { return []; } };
const until = async (f, s) => { for (let i = 0; i < s * 4; i++) { if (await f()) return true; await sleep(250); } return false; };
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : process.env.GITHUB_ACTIONS ? '::error::' : 'FAIL ') + m); if (!c) bad++; };

const before = state(), env = { ...process.env, LAUFWERK_UPDATE_URL: `http://127.0.0.1:${github.address().port}/` }; delete env.ELECTRON_RUN_AS_NODE;
const p = spawn(bin, [`--remote-debugging-port=${PORT}`], { stdio: 'inherit', env }); let gone = false; p.on('exit', () => { gone = true; });
let page; await until(async () => { try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x => x.type === 'page' && x.url.startsWith('http://127.0.0.1')); } catch { /* not yet */ } return page; }, 60);
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let n = 0; const wait = new Map(); ws.onmessage = m => { const j = JSON.parse(m.data); wait.get(j.id)?.(j); };
const ev = expression => new Promise(r => { wait.set(++n, j => r(j.result?.result?.value)); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
await until(() => ev('!!window.laufwerkApp'), 20);
ok(await ev('laufwerkApp.checkUpdate().then(r => r.version)') === '99.0.0', 'newer version found');
ev('laufwerkApp.installUpdate().then(r => { window.updError = r.error || ""; })');
if (!await until(() => gone, 90)) console.log('Meldung der App:', await ev('window.updError'));
ok(gone, 'old app ends');
ok(await until(() => state() && state() !== before, 90), 'app is replaced');
ok(await until(() => processes().length > 0, 60), 'new app starts by itself'); await sleep(3000);
ok(processes().length > 0, 'and keeps running');
if (MAC) ok(!fs.existsSync(path.resolve(bin, '../../../..', 'Laufwerk.app.alt')), 'nothing left over');
for (const pid of processes()) try { process.kill(pid); } catch { /* child of another one */ }
console.log('failed:', bad); process.exit(bad ? 1 : 0);
