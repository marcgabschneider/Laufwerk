// Opens the real app with an empty data folder and clicks through the start screen and the first steps.
// SCREENSHOT=<folder> stores pictures of every step
// node test/start.mjs [app binary]   without argument: Electron from node_modules with desktop/server
import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), bin = process.argv[2], PORT = 9444, sleep = ms => new Promise(r => setTimeout(r, ms));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'laufwerk-app-')), cli = path.join(home, 'claude.js');
const iso = d => new Date(Date.now() + d * 864e5).toLocaleDateString('sv'), DAY = iso(2);
const RACE = iso(70), monday = (Date.now() / 864e5 + 3 | 0) % 7, W3 = iso(14 - monday), W3END = iso(20 - monday); // third week of a plan that starts today
// fake Claude Code: signed in after `auth login`; as coach it creates, changes and deletes one workout, creates and changes a plan;
// as planner it writes the weeks it was asked for
fs.writeFileSync(cli, `const fs = require('fs'), flag = __dirname + '/angemeldet', a = process.argv.slice(2).join(' ');
if (a === 'auth status') { const on = fs.existsSync(flag); console.log(JSON.stringify({ loggedIn: on })); process.exit(on ? 0 : 1); }
if (a === 'auth login') { console.log('https://example.org/anmelden'); setTimeout(() => { fs.writeFileSync(flag, ''); process.exit(0); }, 2500); return; }
let s = ''; process.stdin.on('data', d => s += d); process.stdin.on('end', () => {
  const done = s.lastIndexOf('### Tool-Ergebnis') > s.lastIndexOf('### Athlet'), q = s.slice(s.lastIndexOf('### Athlet'));
  const wk = (index, change) => ({ index, phase: 'build', targetKm: 30, days: [{ dow: 1, type: 'quality', title: 'Schwelle', dsl: 'WU 2km Z2; 3x(8min Z4, 2min Z1); CD 2km Z1' }, { dow: 3, type: 'easy', title: change ? 'Umgebaut' : 'Locker', dsl: change ? 'RUN 7km Z2; 2km HMT' : 'RUN 9km Z2' }, { dow: 6, type: 'long', title: 'Lang', dsl: 'RUN 14km Z2' }], ...(change ? { strength: [{ dow: 3, title: 'Beine', min: 30, exercises: 'Kniebeugen 3×8; Plank' }] } : {}) });
  const plan = l => console.log(JSON.stringify({ type: 'result', result: JSON.stringify({ summary: 'Testplan', rpPace: '4:30', weeks: l }) }));
  if (/Erstelle einen vollständigen/.test(q)) return plan([...q.matchAll(/^W(\\d+): \\d{4}/gm)].map(m => wk(Number(m[1]))));
  if (/Ändere den bestehenden/.test(q)) return plan(/Gib die Wochen ([\\d, ]+) vollständig/.exec(q)[1].split(', ').map(n => wk(Number(n), true)));
  const planned = { distance_km: 10, race_date: '${RACE}', target_time: '45:00', name: 'Testrennen' };
  const call = done ? null : /plan erstellen/.test(q) ? ['create_plan', planned] : /trotzdem/.test(q) ? ['create_plan', { ...planned, confirmed: true }] : /schwellenpace/.test(q) ? ['set_threshold_pace', { pace: '4:05' }] : /mehr umfang/.test(q) ? ['change_volume', { percent: 15 }]
    : /umbauen/.test(q) ? ['change_plan', { wish: 'Kraft dazu', from: '${W3}', to: '${W3END}' }] : /anlegen/.test(q) ? ['set_workout', { date: '${DAY}', title: 'Lockerer Testlauf', dsl: 'RUN 50min 5:30-5:50', type: 'easy' }]
    : /ändern/.test(q) ? ['set_workout', { date: '${DAY}', title: 'Schwellenlauf', dsl: 'WU 15min Z2; 20min 4:10-4:20; CD 10min Z1', type: 'quality' }] : /löschen/.test(q) ? ['remove_workout', { date: '${DAY}' }] : null;
  const text = /Which language/.test(q) ? (/## Language/.test(fs.readFileSync(process.argv[process.argv.indexOf('--system-prompt-file') + 1], 'utf8')) ? 'Answer in English' : 'nein') : call ? '' : /tabelle/.test(q) ? '## Vergleich\\n\\n| Lauf | Pace |\\n|---|---|\\n| **locker** | 5:30 |\\n\\n1. eins\\n2. <img src=x>' : 'Antwort der KI', all = { text, tool_calls: call ? [{ name: call[0], input: call[1] }] : [] };
  const end = () => console.log(JSON.stringify({ type: 'result', result: text, structured_output: all })), ev = event => console.log(JSON.stringify({ type: 'stream_event', event }));
  if (!/tabelle/.test(q)) return end();
  ev({ type: 'content_block_start', content_block: { type: 'tool_use', name: 'StructuredOutput' } }); const j = JSON.stringify(all);
  ev({ type: 'content_block_delta', delta: { partial_json: j.slice(0, 30) } }); setTimeout(() => { ev({ type: 'content_block_delta', delta: { partial_json: j.slice(30) } }); end(); }, 3000);
});`);
// fake Intervals.icu: one run yesterday, one today with a track, the first answer is a server error
let glitch = true, calendar = [];
const icu = http.createServer(async (req, res) => {
  let b = ''; for await (const d of req) b += d;
  const send = (j, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
  if (req.headers.authorization !== 'Basic ' + Buffer.from('API_KEY:testkey12345').toString('base64')) return send({ error: 'Unauthorized' }, 401);
  if (/activities/.test(req.url) && glitch) { glitch = false; return send({ error: 'down' }, 503); }
  if (/activity.*streams/.test(req.url)) { const n = [...Array(200).keys()]; return send([{ type: 'time', data: n }, { type: 'distance', data: n.map(i => i * 45) }, { type: 'latlng', data: n.map(i => 53.5 + Math.sin(i / 32) * 0.01), data2: n.map(i => 10 + Math.cos(i / 32) * 0.02) }, { type: 'heartrate', data: n.map(i => 120 + Math.round(i / 5)) }, { type: 'velocity_smooth', data: n.map(i => 3 + Math.sin(i / 20) / 2) }, { type: 'altitude', data: n.map(i => 20 + Math.round(8 * Math.sin(i / 30))) }]); }
  if (/activity\/i3/.test(req.url)) return send({ id: 'i3', type: 'Ride', name: 'Radtour', distance: 30000, moving_time: 3600 });
  if (/activity/.test(req.url)) return send({ id: 'i2', type: 'Run', total_elevation_gain: 44, average_cadence: 86 });
  if (/activities/.test(req.url)) { const q = new URL(req.url, 'http://x').searchParams; return send([[-1, 'Lauf aus Intervals', 8000], [0, 'Lauf von heute', 9000], [0, 'Radtour', 30000]].map(([o, name, distance], i) => [iso(o), name, distance, i]).filter(([d]) => d >= q.get('oldest') && d <= q.get('newest')).map(([d, name, distance, i]) => ({ id: 'i' + (i + 1), type: i === 2 ? 'Ride' : 'Run', start_date: d + (i === 2 ? 'T10:00:00Z' : 'T06:00:00Z'), start_date_local: d + (i === 2 ? 'T11:00:00' : 'T07:00:00'), name, distance, moving_time: i === 2 ? 3600 : 2700, elapsed_time: i === 2 ? 3600 : 2700, average_heartrate: 145, max_heartrate: 160, source: 'GARMIN_CONNECT' }))); }
  if (/wellness/.test(req.url)) return send([]);
  if (/bulk-delete/.test(req.url)) { calendar = []; return send({ eventsDeleted: 1 }); }
  if (req.method === 'POST') { calendar = JSON.parse(b); return send(calendar.map((e, i) => ({ ...e, id: i + 1 }))); }
  if (/events/.test(req.url)) return send([]);
  send({ id: 'i0', name: 'Test Läufer', sportSettings: [{ id: 7, types: ['Run'] }] });
}).listen(0, '127.0.0.1');
await new Promise(r => icu.on('listening', r));
// fake map: every piece is the same picture; keeps what was asked for
const tiles = [], PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const map = http.createServer((req, res) => { tiles.push(req.url); res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); }).listen(0, '127.0.0.1');
await new Promise(r => map.on('listening', r));
// fake GitHub: a newer version whose file does not match its checksum
const release = http.createServer((req, res) => { if (/datei/.test(req.url)) return res.end('kein Installer'); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ body: 'Text\n\nStand 1.1.2099 · Version 99.1.0', assets: ['win-x64.exe', 'win-arm64.exe', 'mac-arm64.dmg', 'mac-x64.dmg'].map(n => ({ name: 'Laufwerk-' + n, size: 14, digest: 'sha256:' + '0'.repeat(64), browser_download_url: `http://${req.headers.host}/datei` })) })); }).listen(0, '127.0.0.1');
await new Promise(r => release.on('listening', r));
fs.writeFileSync(path.join(home, 'einstellungen.env'), `CLAUDE_BIN=${cli}\nINTERVALS_BASE_URL=http://127.0.0.1:${icu.address().port}\nLAUFWERK_KARTE_URL=${process.env.KARTE || `http://127.0.0.1:${map.address().port}/{z}/{x}/{y}`}\n`);
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : process.env.GITHUB_ACTIONS ? '::error::' : 'FAIL ') + m); if (!c) bad++; };

let running; // closed after a failure too, otherwise it disturbs the next run
async function open(language = 'de-DE') {
  const args = [...(bin ? [] : [path.join(here, '..')]), `--remote-debugging-port=${PORT}`, `--user-data-dir=${home}`, '--disable-features=CalculateNativeWinOcclusion']; // clicks count even if another window covers this one
  const p = spawn(bin || createRequire(import.meta.url)('electron'), args, { stdio: 'inherit', env: { ...process.env, LAUFWERK_UPDATE_URL: `http://127.0.0.1:${release.address().port}/` } }), gone = new Promise(r => p.on('exit', r)); running = p;
  let page; for (let i = 0; i < 120 && !page; i++) { await sleep(500); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x => x.type === 'page' && x.url.startsWith('http://127.0.0.1')); } catch { /* not yet */ } }
  if (!page) { p.kill(); throw new Error('Fenster öffnet sich nicht\n' + fs.readFileSync(path.join(home, 'laufwerk.log'), 'utf8')); }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let n = 0; const wait = new Map(); ws.onmessage = m => { const j = JSON.parse(m.data); if (wait.has(j.id)) wait.get(j.id)(j); };
  const cdp = (method, params = {}) => new Promise(r => { wait.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async e => { const r = (await cdp('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  const until = async e => { for (let i = 0; i < 60; i++) { if (await ev(`return !!(${e})`).catch(() => false)) return true; await sleep(250); } return false; };
  await cdp('Network.enable'); await cdp('Network.setExtraHTTPHeaders', { headers: { 'Accept-Language': language } }); await cdp('Page.reload'); await sleep(500); // the language of the system, whatever this computer has
  return { cdp, ev, until, url: new URL(page.url).origin, close: async () => { ev('window.close()').catch(() => {}); await Promise.race([gone, sleep(10000).then(() => { p.kill(); throw new Error('App beendet sich nicht'); })]); } };
}
const shot = async (a, name) => { if (process.env.SCREENSHOT) fs.writeFileSync(path.join(process.env.SCREENSHOT, name + '.png'), Buffer.from((await a.cdp('Page.captureScreenshot')).result.data, 'base64')); };
const now = n => `document.querySelector('#start .now .start-n')?.textContent === '${n}'`;
const single = `(await (await fetch('/api/doc?path=data/users/local/einheiten')).json()).data`;
const says = (a, text) => a.ev(`const i = document.querySelector('#c-input'); i.value = '${text}'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-act=coach-send]').click()`);
const post = (u, b) => `const r=await fetch('${u}',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${JSON.stringify(b)})});return await r.json()`;
try {
  let a = await open();
  ok(await a.until(now(1)), 'empty start: step 1 of the start screen');
  ok(await a.ev(`const w = [...document.querySelectorAll('.start-step')].map(x => Math.round(x.getBoundingClientRect().width)); return w.length === 3 && new Set(w).size === 1 && document.querySelectorAll('.later').length === 2 && document.querySelector('.shell').inert && document.querySelectorAll('#start .ki').length === 3`), 'three equal bars, 2 and 3 greyed out, Laufwerk itself covered');
  await shot(a, '1-ki');
  await a.ev(`window.opened = []; window.open = u => { opened.push(u); return null; }; document.querySelector('[data-style=claude-cli]').click()`);
  ok(await a.until(`document.querySelector('#start [role=status] a[href="https://example.org/anmelden"]')`), 'sign-in runs, address of the page is offered'); await shot(a, '1-anmelden');
  ok(await a.until(now(2)) && await a.ev(`return opened.join() === 'https://intervals.icu/signup' && (await (await fetch('/api/me')).json()).ai.active`), 'step 2 opens the registration of Intervals.icu'); await shot(a, '2-intervals');
  await a.ev(`document.querySelector('#gmc-key').value = 'falsch12345'; document.querySelector('[data-act=gm-connect]').click()`);
  ok(await a.until(`/Schlüssel/.test(document.querySelector('#start .now p[style]')?.textContent)`), 'wrong key is explained');
  await a.ev(`document.querySelector('#gmc-key').value = 'testkey12345'; document.querySelector('[data-act=gm-connect]').click()`);
  ok(await a.until(now(3)), 'step 3 asks for the profile');
  await a.ev(`const f = document.querySelector('#q-name'); f.value = 'Alex'; f.dispatchEvent(new Event('change', { bubbles: true })); window.fieldKept = f`);
  ok(await a.until(`(await (await fetch('/api/me')).json()).connections.quelleLastSync`), 'runs load in spite of a server error'); await sleep(1500); await shot(a, '3-profil');
  ok(await a.ev(`return document.querySelector('#q-name') === fieldKept && fieldKept.value === 'Alex'`), 'typing is not interrupted by the loading');
  await a.ev(`document.querySelector('[data-act=start-done]').click()`); await sleep(900); await shot(a, '4-uebergang');
  ok(await a.until(`document.querySelector('#start').hidden && !document.querySelector('.shell').inert && document.querySelector('#coach #c-input')`), 'transition to Laufwerk'); await shot(a, '5-laufwerk');
  // today's run: its values and the way instead of the plan, and a talk about it
  ok(await a.until(`document.querySelector('.wk-hero .track path')`) && await a.ev(`const t = document.querySelector('.wk-hero').innerText; return /Lauf von heute/.test(t) && /9,00/.test(t) && /5:00/.test(t) && /172/.test(t)`), 'start page shows the finished run'); await shot(a, '5-erledigt');
  if (!process.env.KARTE) ok(await a.until(`[...document.querySelectorAll('.wk-hero .map image')].length`) && await a.ev(`const at = [...document.querySelector('.wk-hero .track').querySelectorAll('image')].map(i => i.getAttribute('href')); return at.length < 13 && (await Promise.all(at.map(u => fetch(u)))).every(r => r.ok) && (await fetch('/api/karte?z=99&x=0&y=0')).status === 400`)
    && tiles.every(t => { const [, z, x, y] = t.split('/').map(Number), n = 2 ** z; return Math.abs(x / n - 190 / 360) < 0.001 && Math.abs(y / n - 0.3232) < 0.002; }), 'the map of the right place lies behind the way');
  await a.ev(`document.querySelector('.wk-hero [data-act=open-act]').click()`); ok(await a.until(`document.querySelector('.act-sheet table')`), 'its details open');
  ok(await a.ev(`const c = [...document.querySelectorAll('.act-sheet [data-curve]')], r = c[0].getBoundingClientRect(), move = (el, x) => el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: r.top + 40 }));
    move(c[0], r.left + r.width * (44 + 628 / 2) / 680); const tips = c.map(x => x.querySelector('.tip')).map(t => t.hidden ? '' : t.textContent); window.curveTips = tips;
    return c.length === 3 && /^1(39|40) bpm · 1:(39|40) · 4,[45]\\d km$/.test(tips[0]) && /^\\d:\\d\\d\\/km · 1:/.test(tips[1]) && /^\\d+ m · 1:/.test(tips[2])`), 'pointing at one curve shows the values of that moment in all of them'); await shot(a, '5-kurven');
  ok(await a.ev(`document.querySelector('.act-sheet h2').dispatchEvent(new PointerEvent('pointermove', { bubbles: true })); return [...document.querySelectorAll('.act-sheet .tip')].every(t => t.hidden)`), 'they disappear beside the curves');
  await a.ev(`document.querySelector('[data-act=close-act-btn]').click()`);
  await a.ev(`document.querySelector('.wk-hero [data-act=act-coach]').click()`); ok(await a.ev(`return /Lauf „Lauf von heute“: 9,00 km · 45:00 · 5:00\\/km.*Rad „Radtour“: 30,00 km · 1:00:00 · 30,0 km\\/h/.test(document.querySelector('.msg.user').textContent)`), 'the coach knows everything done that day');
  ok(await a.ev(`document.querySelector('[data-tab=heute]').click(); const c = document.querySelectorAll('.wk-hero.done'); if (c.length !== 2 || !/Rad.*Radtour.*30,00.*30,0.*km\\/h/.test(c[1].textContent.replace(/\\s+/g, ' '))) return false; c[1].querySelector('[data-act=open-act]').click(); return true`) && await a.until(`/30,0/.test(document.querySelector('.act-sheet .metrics')?.textContent)`), 'a ride stands on the start page and opens'); await shot(a, '5-rad');
  await a.ev(`document.querySelector('.act-sheet [data-act=act-coach]').click()`); ok(await a.ev(`return !document.querySelector('.act-sheet') && /Radtour/.test(document.querySelector('.msg.user').textContent)`), 'and can be discussed from there');
  await says(a, 'Bitte als tabelle'); ok(await a.until(`document.querySelector('#ai-live h4')`), 'the answer appears while it is written');
  ok(await a.until(`!document.querySelector('#ai-live') && document.querySelector('.msg.ai td b')?.textContent === 'locker' && document.querySelectorAll('.msg.ai ol li').length === 2`) && await a.ev(`return !document.querySelector('.msg img') && !/[|#]/.test([...document.querySelectorAll('.msg.ai')].pop().innerText)`), 'tables and lists are formatted, HTML is not'); await shot(a, '5-chat');
  // the coach without a training plan
  await says(a, 'Bitte anlegen'); ok(await a.until(`${single}?.days?.some(d => d.date === '${DAY}' && d.title === 'Lockerer Testlauf')`), 'coach creates a workout without a plan');
  await a.until(`document.querySelector('[data-act=coach-send]')`); await a.ev(`document.querySelector('[data-tab=kalender]').click()`); ok(await a.until(`/Lockerer Testlauf/.test(document.querySelector('#main').innerText)`), 'calendar shows it'); await shot(a, '6-kalender');
  await a.ev(post('/api/quelle/plan', {})); ok(calendar[0]?.start_date_local === DAY + 'T00:00:00' && /Testlauf/.test(calendar[0].name), 'and it is sent to Intervals.icu');
  await says(a, 'Bitte ändern'); ok(await a.until(`${single}?.days?.length === 1 && ${single}.days[0].title === 'Schwellenlauf'`), 'coach changes it');
  await a.until(`document.querySelector('[data-act=coach-send]')`); await a.ev(`document.querySelector('[data-tab=heute]').click()`); const threshold = `document.querySelector('#threshold')?.textContent`, old = await a.ev(`return ${threshold}`);
  await says(a, 'Setz meine schwellenpace'); const read = `(await (await fetch('/api/doc?path=data/users/local/profile')).json()).data.profile.lt2Pace`;
  ok(await a.until(`${threshold} === '4:05/km' && document.querySelector('[data-act=undo-plan]')`) && await a.until(`${read} === 245`) && old !== '4:05/km', 'coach sets the threshold pace, the start page shows it');
  await a.ev(`document.querySelector('[data-tab=daten]').click()`); ok(await a.until(`document.querySelector('#p-lt2')?.value === '4:05'`), 'and so do the settings');
  await a.ev(`document.querySelector('[data-act=undo-plan]').click()`); ok(await a.until(`document.querySelector('#p-lt2')?.value === '' && document.querySelector('#p-lt2').placeholder + '/km' === '${old}' && ${read} === null`), 'undoing brings the computed one back');
  await says(a, 'Bitte löschen'); ok(await a.until(`!(${single}?.days || []).length`), 'coach deletes it');
  await a.until(`document.querySelector('[data-act=coach-send]')`); await a.ev(post('/api/quelle/plan', {})); ok(calendar.length === 0, 'and it disappears from Intervals.icu');
  // a whole plan from the chat: one objection, then it is done
  const planDoc = `(await (await fetch('/api/doc?path=data/users/local/plan')).json()).data?.plan`, kraftDoc = `(await (await fetch('/api/doc?path=data/users/local/kraft')).json()).data?.items`, ready = `document.querySelector('[data-act=coach-send]')`;
  await a.until(ready); await a.ev(`window.toolsBefore = document.querySelectorAll('.msg.ai').length`); await says(a, 'Bitte plan erstellen'); await a.until(`${ready} && document.querySelectorAll('.msg.ai').length > toolsBefore`);
  ok(await a.ev(`return !${planDoc} && !document.querySelector('[data-act=undo-plan]')`), 'ambitious goal: the coach asks first, no plan yet');
  await says(a, 'trotzdem'); ok(await a.until(`${planDoc}?.weeks?.length >= 10`), 'after the confirmation the whole plan is there'); await a.until(ready);
  await a.ev(`document.querySelector('[data-tab=plan]').click()`); ok(await a.until(`document.querySelectorAll('.week').length >= 10 && document.querySelector('[data-act=adjust]')`), 'plan tab shows it'); await shot(a, '6-plan');
  const km = () => a.ev(`return ${planDoc}.weeks.map(w => w.estKm)`), k0 = await km();
  await says(a, 'Bitte mehr umfang'); await a.until(`${ready} && document.querySelector('[data-act=undo-plan]')`); await sleep(400); const k1 = await km(), f = k1[4] / k0[4];
  ok(f > 1.1 && f < 1.2 && k1[k1.length - 1] === k0[k0.length - 1], `more volume for the whole plan (${k0[4]} -> ${k1[4]} km), race week stays`);
  await a.ev(`document.querySelector('[data-act=undo-plan]').click()`); await sleep(600); ok(String(await km()) === String(k0), 'undo brings the old plan back');
  await says(a, 'Bitte umbauen'); await a.until(`${ready} && document.querySelector('[data-act=undo-plan]')`); await sleep(400);
  ok(await a.ev(`return ${planDoc}.weeks.flatMap(w => w.days).find(d => d.title === 'Umgebaut').dsl === 'RUN 7km Z2; 2km 4:38-4:47'`), 'half marathon pace written out for the goal');
  ok(await a.ev(`return ${planDoc}.weeks.filter(w => w.days.some(d => d.title === 'Umgebaut')).map(w => w.start).join() === '${W3}' && ${kraftDoc}.length === 1`), 'one week rebuilt with strength, the others stay'); await shot(a, '6-woche');
  await a.ev(`document.querySelector('.week:nth-of-type(2) [data-act=week-coach]').click()`); ok(await a.ev(`return /^Ändere Woche 2 \\(\\d/.test(document.querySelector('#c-input').value)`), 'button of a week opens the chat with this week');
  await a.ev(`document.querySelector('[data-act=adjust]').click()`); await shot(a, '6-anpassen'); await a.ev(`document.querySelector('[data-act=adjust-go]').click()`); ok(await a.ev(`return /ganzen Plans um 10/.test(document.querySelector('#c-input').value)`), 'button of the plan offers wishes'); await a.ev(`document.querySelector('#c-input').value = ''`);
  // strength by hand: in the calendar, not on the watch
  await a.ev(`document.querySelector('[data-tab=kalender]').click(); document.querySelector('.card [data-act=kraft]').click(); const set = (i, v) => { const x = document.querySelector(i); x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); }; set('#kr-title', 'Rumpf'); set('#kr-notes', 'Plank 3×45 s')`); await shot(a, '6-kraft');
  await a.ev(`document.querySelector('[data-act=save-kraft]').click()`); ok(await a.until(`${kraftDoc}?.length === 2 && /Rumpf/.test(document.querySelector('.cal').innerText)`), 'strength added in the calendar');
  await a.ev(post('/api/quelle/plan', {})); ok(calendar.length > 0 && calendar.every(e => e.type === 'Run' && !/Rumpf|Beine/.test(e.name)), 'only the runs go to Intervals.icu');
  await a.ev(`document.querySelector('[data-tab=plan]').click(); document.querySelector('[data-act=new-plan]').click(); document.querySelector('[data-act=new-plan-yes]').click()`); ok(await a.until(`!${planDoc} && document.querySelector('#w-target')`), 'plan discarded, form is back');
  // the form: the same question for an ambitious goal
  await a.ev(`const set = (i, v) => { const x = document.querySelector(i); x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); }; set('#w-target', '38:00'); document.querySelector('[data-act=make-plan-ai]').click()`); ok(await a.until(`document.querySelector('[data-act=hard-yes]') && /ehrgeizig/.test(document.querySelector('.note.warn').innerText)`), 'form names the reasons'); await shot(a, '6-ehrgeizig');
  await a.ev(`document.querySelector('[data-act=suggest-no]').click(); const x = document.querySelector('#w-target'); x.value = ''; x.dispatchEvent(new Event('input', { bubbles: true }))`);
  // midnight passes while the window is open
  await a.ev(`document.querySelector('[data-tab=heute]').click(); document.activeElement.blur(); const D = Date; window.Date = class extends D { constructor(...x) { super(...(x.length ? x : [D.now() + 864e5])); } }; document.dispatchEvent(new Event('visibilitychange')); window.Date = D`);
  ok(await a.ev(`return !/Lauf von heute/.test(document.querySelector('.wk-hero').innerText)`), 'the next day starts by itself');
  // new best time from an imported run: adjust the date and save
  await a.ev(`const f = new FormData(); f.append('files', new File(['Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR\\nRunning,2026-09-20 07:00:12,false,"Lauf",10.05,800,00:41:10,148,165\\n'], 'lauf.csv')); await fetch('/api/import', { method: 'POST', body: f })`);
  await a.cdp('Page.reload'); await a.until(`document.querySelector('[data-act=pb-edit]')`);
  await a.ev(`document.querySelector('[data-act=pb-edit]').click(); const d = document.querySelector('#pb-date'); window.pbBefore = d.value; d.value = '2026-09-19'; d.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-act=pb-save]').click()`);
  const saved = await a.until(`(await (await fetch('/api/doc?path=data/users/local/profile')).json()).data?.profile?.efforts?.some(e => e.date === '2026-09-19')`);
  ok(saved && await a.ev(`return window.pbBefore === '2026-09-20' && !document.querySelector('[data-act=pb-edit]')`), 'best time saved with the changed date');
  // typing a goal time and going straight to the next field or button: nothing is lost
  await a.ev(`document.querySelector('[data-tab=plan]').click()`); await a.until(`document.querySelector('#w-target')`);
  const press = async sel => { const [x, y] = await a.ev(`const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.left + 20, r.top + 10]`); for (const type of ['mousePressed', 'mouseReleased']) { await a.cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(80); } await sleep(150); };
  await press('#w-target'); await a.cdp('Input.insertText', { text: '45:00' }); await press('#w-name'); await a.cdp('Input.insertText', { text: 'Testlauf' });
  ok(await a.ev(`return document.querySelector('#w-name').value === 'Testlauf' && document.querySelector('#w-target').value === '45:00'`), 'next field takes the text right away');
  await press('#w-target'); await a.cdp('Input.insertText', { text: '0' }); await press('[data-tab=daten]'); ok(await a.ev(`return !!document.querySelector('#p-name')`), 'the click after typing counts');
  // chat window: small shows the logo of the AI, large takes the whole page
  const chat = () => a.ev(`const v = x => !!document.querySelector(x).getClientRects().length; return [v('#main'), v('#coach'), v('#coach-fab')].map(Number).join('')`);
  await press('[data-act=coach-min]'); ok(await chat() === '101' && await a.ev(`return document.querySelector('#coach-fab').ariaLabel === 'Coach öffnen (Claude)' && !!document.querySelector('#coach-fab svg[fill="#D97757"]')`), 'chat minimized to the logo');
  { const [x, y] = await a.ev(`const r = document.querySelector('#coach-fab').getBoundingClientRect(); return [r.left + 32, r.top + 32]`); await a.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(320); await shot(a, '8-sprung'); }
  await a.cdp('Page.reload'); await a.until(`document.querySelector('#start').hidden`); ok(await chat() === '101', 'stays minimized after a restart');
  await press('#coach-fab'); ok(await chat() === '110', 'a click brings it back'); await press('[data-act=coach-big]'); ok(await chat() === '010', 'large'); await shot(a, '9-gross');
  await press('[data-tab=plan]'); ok(await chat() === (await a.ev('return innerWidth < 1100') ? '101' : '110'), 'another page moves it aside, minimized in a narrow window');
  // updates: the newer version is offered, a damaged file is not installed
  await a.ev(`document.querySelector('[data-tab=daten]').click()`); ok(await a.until(`/99.1.0/.test(document.querySelector('#update [data-act=upd-install]')?.textContent)`), 'newer version is offered'); await a.ev(`document.querySelector('#update').scrollIntoView({ block: 'center' })`); await shot(a, '7-update');
  await a.ev(`document.querySelector('[data-act=upd-install]').click()`); ok(await a.until(`/nichts installiert/.test(document.querySelector('#upd-msg').textContent)`), 'damaged file is refused');
  // the AI can be changed later in the settings
  await a.ev(`document.querySelector('[data-tab=daten]').click()`); ok(await a.until(`document.querySelectorAll('#main .ki').length === 3 && document.querySelector('#main .ki[data-style=claude-cli]').ariaPressed === 'true'`), 'settings show the AI');
  await a.ev(`document.querySelector('#main .ki').scrollIntoView({ block: 'center' })`); await shot(a, '7-einstellungen');
  await a.ev(`document.querySelector('#main [data-act=ki-none]').click()`); ok(await a.until(`document.querySelector('#c-input').disabled`), 'without AI the chat is off');
  await a.ev(`document.querySelector('#main [data-style=claude-cli]').click()`); ok(await a.until(`!document.querySelector('#c-input').disabled`), 'AI added in the settings');
  await a.close(); await sleep(500);
  ok(await fetch(a.url).then(() => false, () => true), 'closing the window ends the server');
  ok(fs.existsSync(path.join(home, 'daten/users/local')), 'data is stored in the app folder');
  a = await open(); ok(await a.until(`document.querySelector('#start').hidden && document.querySelector('#coach #c-input')`), 'restart goes straight to Laufwerk'); await a.close(); await sleep(500);
  // English by the language of the system: every page, a run, a session, an answer of the coach
  a = await open('en-US'); ok(await a.until(`document.documentElement.lang === 'en' && document.querySelector('#start').hidden && /Overview/.test(document.querySelector('.tabs').innerText)`), 'English system: English Laufwerk');
  const left = []; // words that are only German, apart from the texts of the athlete and the AI
  const look = async name => { await sleep(500); left.push(...await a.ev(`const all = [...document.querySelectorAll('[title],[placeholder],[aria-label]')].map(e => [e.title, e.placeholder, e.ariaLabel].join(' ')).join(' ') + document.body.innerText; const t = all.replace(document.querySelector('#chat-pick')?.innerText || ' ', ''); return (t.replace(/Test Läufer|Testplan|Lauf von heute|Lauf aus Intervals|Lockere?r?|Umgebaut|Schwelle|Testrennen|Aufbau|Beine|Rumpf|Antwort der KI|Kniebeugen/g, '').match(/[^\\s]*[äöüßÄÖÜ][^\\s]*|\\b(der|die|das|und|oder|mit|von|vom|vor|bis|kein|keine|noch|nicht|heute|Woche|Wochen|Einheit|Läufe|Zeit|Ziel|Strecke|geplant|gelaufen|erledigt|Umfang|Datum)\\b/g) || []).map(w => '${name}: ' + w)`)); await shot(a, 'en-' + name); };
  await look('overview'); if (await a.ev(`return !!document.querySelector('.wk-hero [data-act=open-act]')`)) { await a.ev(`document.querySelector('.wk-hero [data-act=open-act]').click()`); await a.until(`document.querySelector('.act-sheet table')`); await look('run'); await a.ev(`document.querySelector('[data-act=close-act-btn]').click()`); }
  for (const [tab, name] of [['kalender', 'calendar'], ['plan', 'plan'], ['daten', 'settings']]) { await a.ev(`document.querySelector('[data-tab=${tab}]').click()`); await look(name); }
  await a.ev(`document.querySelector('[data-act=checkin]').click()`); await look('checkin'); await a.ev(`document.querySelector('[data-act=close-ck-btn]').click()`);
  await says(a, 'plan erstellen'); await a.until(`${ready} && document.querySelectorAll('.msg.ai').length === 1`); await says(a, 'trotzdem'); ok(await a.until(`${planDoc}?.weeks?.length >= 10 && ${ready}`), 'plan in the English app'); await a.ev(`document.querySelector('[data-act=chat-new]').click()`);
  for (const [tab, name] of [['heute', 'overview-plan'], ['kalender', 'calendar-plan'], ['plan', 'weeks']]) { await a.ev(`document.querySelector('[data-tab=${tab}]').click()`); await look(name); }
  await a.ev(`document.querySelector('[data-act=adjust]').click()`); await look('adjust'); await a.ev(`document.querySelector('.week:nth-of-type(2) [data-act=open-day]').click()`); await look('session');
  await a.ev(`document.querySelector('[data-act=close-sheet-btn]').click(); document.querySelector('[data-tab=kalender]').click(); document.querySelector('.card [data-act=kraft]').click()`); await look('strength'); await a.ev(`document.querySelector('[data-act=close-kraft-btn]').click()`);
  ok(!left.length, 'no German left: ' + left.slice(0, 20).join(', '));
  await says(a, 'Which language?'); ok(await a.until(`[...document.querySelectorAll('.msg.ai')].at(-1)?.textContent === 'Answer in English'`), 'the coach is told to answer in English');
  await a.ev(`document.querySelector('[data-tab=daten]').click(); const l = document.querySelector('#language'); window.stale = l.value; l.value = 'de'; l.dispatchEvent(new Event('change', { bubbles: true }))`);
  ok(await a.until(`document.documentElement.lang === 'de' && /Übersicht/.test(document.querySelector('.tabs').innerText) && document.querySelector('#language')?.value === 'de'`), 'German chosen in the settings wins'); await a.close();
} catch (e) { console.log(e); bad++; running?.kill(); }
await sleep(500); try { fs.rmSync(home, { recursive: true, force: true }); } catch { /* files still open on Windows */ }
console.log('failed:', bad); process.exit(bad ? 1 : 0);
