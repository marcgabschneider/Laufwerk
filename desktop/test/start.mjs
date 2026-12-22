// Opens the real app with an empty data folder and clicks through the first steps.
// node test/start.mjs [app binary]   without argument: Electron from node_modules with desktop/server
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), bin = process.argv[2], PORT = 9444, sleep = ms => new Promise(r => setTimeout(r, ms));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'laufwerk-app-')), cli = path.join(home, 'claude.js');
fs.writeFileSync(cli, 'process.stdin.resume();process.stdin.on("end",()=>console.log(JSON.stringify({result:"Antwort der KI"})));');
fs.writeFileSync(path.join(home, 'einstellungen.env'), `LLM_API_STYLE=claude-cli\nCLAUDE_BIN=${cli}\n`); // present = no question at the first start
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

async function open() {
  const args = [...(bin ? [] : [path.join(here, '..')]), `--remote-debugging-port=${PORT}`, `--user-data-dir=${home}`];
  const p = spawn(bin || createRequire(import.meta.url)('electron'), args, { stdio: 'inherit' }), gone = new Promise(r => p.on('exit', r));
  let page; for (let i = 0; i < 120 && !page; i++) { await sleep(500); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x => x.type === 'page' && x.url.startsWith('http://127.0.0.1')); } catch { /* not yet */ } }
  if (!page) { p.kill(); throw new Error('Fenster öffnet sich nicht\n' + fs.readFileSync(path.join(home, 'laufwerk.log'), 'utf8')); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let n = 0; const wait = new Map(); ws.onmessage = m => { const j = JSON.parse(m.data); if (wait.has(j.id)) wait.get(j.id)(j); };
  const cdp = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async e => { const r = (await cdp('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const until = async e => { for (let i = 0; i < 60; i++) { if (await ev(`return !!(${e})`).catch(() => false)) return true; await sleep(250); } return false; };
  return { cdp, ev, until, url: new URL(page.url).origin, close: async () => { ev('window.close()').catch(() => {}); await Promise.race([gone, sleep(10000).then(() => { p.kill(); throw new Error('App beendet sich nicht'); })]); } };
}
const post = (u, b) => `const r=await fetch('${u}',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${JSON.stringify(b)})});return await r.json()`;
try {
  let a = await open();
  ok(await a.until(`document.querySelector('#coach #c-input') && /Trainingshistorie verbinden/.test(document.body.innerText)`), 'window shows Laufwerk without login');
  ok((await a.ev(`return (await (await fetch('/api/me')).json()).ai.active`)) === true, 'AI is ready');
  const r = await a.ev(post('/api/ai', { mode: 'coach', messages: [{ role: 'user', content: 'Hallo' }] })); ok(r.content?.[0]?.text === 'Antwort der KI', 'coach answers ' + JSON.stringify(r).slice(0, 200));
  // new best time from an imported run: adjust the date and save
  await a.ev(`const f = new FormData(); f.append('files', new File(['Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR\\nRunning,2026-09-20 07:00:12,false,"Lauf",10.05,800,00:41:10,148,165\\n'], 'lauf.csv')); await fetch('/api/import', { method: 'POST', body: f })`);
  await a.cdp('Page.reload'); await a.until(`document.querySelector('[data-act=pb-edit]')`);
  await a.ev(`document.querySelector('[data-act=pb-edit]').click(); const d = document.querySelector('#pb-date'); window.pbBefore = d.value; d.value = '2026-09-19'; d.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-act=pb-save]').click()`);
  const saved = await a.until(`(await (await fetch('/api/doc?path=data/users/local/profile')).json()).data?.profile?.efforts?.some(e => e.date === '2026-09-19')`);
  ok(saved && await a.ev(`return window.pbBefore === '2026-09-20' && !document.querySelector('[data-act=pb-edit]')`), 'best time saved with the changed date');
  if (process.env.SCREENSHOT) fs.writeFileSync(process.env.SCREENSHOT, Buffer.from((await a.cdp('Page.captureScreenshot')).result.data, 'base64'));
  await a.close(); await sleep(500);
  ok(await fetch(a.url).then(() => false, () => true), 'closing the window ends the server');
  ok(fs.existsSync(path.join(home, 'daten/users/local')), 'data is stored in the app folder');
  a = await open(); ok(await a.until(`document.querySelector('#coach #c-input')`), 'opens again after a restart'); await a.close();
} catch (e) { console.log(e); bad++; }
await sleep(500); try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* files still open on Windows */ }
console.log('failed:', bad); process.exit(bad ? 1 : 0);
