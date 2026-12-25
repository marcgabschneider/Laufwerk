(function () {
'use strict';
const E = window.RunEngine;
E.useVolumes(window.UMFANG); // web/prompts/umfang.md
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let TODAY = E.isoDate(new Date()); // moves on by itself, see newDay
const DOW_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const fmtDate = (iso, opt) => E.parseDate(iso).toLocaleDateString('de-DE', opt || { weekday: 'short', day: '2-digit', month: '2-digit' });
const fmtNum = (x, d = 0) => x == null || !isFinite(x) ? '–' : Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

// ------------------------------------------------------------ state
const DEFAULT_PROFILE = { name: '', age: null, heightCm: null, weightKg: null, maxHR: null, restHR: null, lthr: null, lt1Pace: null, lt2Pace: null, weeklyKm: null, daysPerWeek: null, longRunDay: 6, strengthPerWeek: null, efforts: [], history: [] };
const S = {
  tab: 'heute', profile: Object.assign({}, DEFAULT_PROFILE), activities: [], plan: null, single: { weeks: [] }, kraft: [], checkins: [], chat: [], chats: [], chatId: null, garmin: null,
  derived: null, syncing: false, coachBusy: false, planUndo: null, aiBusy: false
};
const CAP = { db: null, uid: null, sample: null, tools: false, downloads: null, ready: false };

function derive() {
  S.derived = E.computeState(S.activities, S.profile, TODAY, S.garmin);
}

// ------------------------------------------------------------ persistence (local server, see web/lib/claude-shim.js)

const writeQueue = {};
function queueWrite(key, fn) {
  // one write at a time per document; coalesce bursts
  const q = writeQueue[key] || (writeQueue[key] = { running: null, pending: null });
  q.pending = fn;
  if (!q.running) runQueue(key);
}
async function runQueue(key) {
  const q = writeQueue[key];
  while (q.pending) {
    const fn = q.pending; q.pending = null;
    q.running = fn().catch(e => { if (e && e.code === 'conflict') return otherDevice(); console.warn('save failed', key, e); setSync('Speichern fehlgeschlagen'); });
    await q.running; q.running = null;
  }
  setSync('gespeichert');
}
// ------------------------------------------------------------ a second device (phone)
let reloading = false;
function loadAgain() { reloading = true; history.replaceState(null, '', '#' + S.tab); location.reload(); }
function otherDevice() {
  if (reloading) return; reloading = true;
  alert('Laufwerk wurde inzwischen auf einem anderen Gerät geändert. Hier wird jetzt der neue Stand geladen. Deine letzte Änderung auf diesem Gerät bitte noch einmal machen.');
  loadAgain();
}
/** back to this window: show what another device changed, unless something is being written here */
const idle = () => S.booted && !START && !reloading && !S.coachBusy && !S.aiBusy && !SHEET && !CK && !KR && !($('#c-input') || {}).value
  && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName) && !Object.values(writeQueue).some(q => q.running || q.pending);
async function catchUp() {
  if (idle() && await CAP.db.changed().catch(() => false) && idle()) loadAgain();
}
// ------------------------------------------------------------ chats
// Every coach conversation is kept (data/chat.json) and can be reopened and continued.
function newChatObj() { const t = Date.now(); return { id: 'c' + t.toString(36), title: '', created: t, updated: t, items: [] }; }
function curChat() { return S.chats.find(c => c.id === S.chatId); }
function loadChats(d) {
  if (d && Array.isArray(d.chats)) S.chats = d.chats.filter(c => c && Array.isArray(c.items));
  else if (d && Array.isArray(d.items) && d.items.length) { // older single-chat format
    const c = newChatObj(); c.items = d.items; c.created = d.items[0].t || c.created; c.updated = d.items[d.items.length - 1].t || c.updated; S.chats = [c];
  } else S.chats = [];
  S.chats.forEach(c => { if (!c.title) c.title = chatTitle(c); });
  openChat(null); // always starts with an empty chat
}
function chatTitle(c) { const m = c.items.find(x => x.role === 'user'); return m ? m.content.replace(/\s+/g, ' ').slice(0, 60) : ''; }
function openChat(id) {
  let c = id && S.chats.find(x => x.id === id);
  if (!c) { c = S.chats.find(x => !x.items.length) || newChatObj(); if (!S.chats.includes(c)) S.chats.push(c); }
  S.chatId = c.id; S.chat = c.items; S.planUndo = null;
}
function chatDoc() {
  return { active: S.chatId, chats: S.chats.filter(c => c.items.length).sort((a, b) => b.updated - a.updated).slice(0, 200) };
}
function chatLabel(c) { const d = new Date(c.updated); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}. · ${c.title || 'Chat'}`; }

function userDoc(name) { return CAP.db.doc(`data/users/${CAP.uid}/${name}`); }

function save(what) {
  const all = Array.isArray(what) ? what : [what];
  if (!CAP.db) return; // server not reachable: nothing is saved (boot shows the error)
  setSync('speichert …');
  all.forEach(w => {
    if (w === 'profile') queueWrite('profile', () => userDoc('profile').set({ profile: S.profile, updatedAt: new Date().toISOString() }));
    if (w === 'plan') { // all three: a session can move between the plan and the single ones, the coach changes both runs and strength
      queueWrite('kraft', () => S.kraft.length ? userDoc('kraft').set({ items: S.kraft }) : userDoc('kraft').delete());
      queueWrite('plan', () => S.plan ? userDoc('plan').set({ plan: S.plan }) : userDoc('plan').delete());
      queueWrite('einheiten', () => { const days = singleDays(); return days.length ? userDoc('einheiten').set({ days }) : userDoc('einheiten').delete(); });
    }
    if (w === 'vorlage') queueWrite('vorlage', () => S.vorlage ? userDoc('vorlage').set(S.vorlage) : userDoc('vorlage').delete());
    if (w === 'checkins') queueWrite('checkins', () => userDoc('checkins').set({ items: S.checkins.slice(-120) }));
    if (w === 'chat') queueWrite('chat', () => userDoc('chat').set(chatDoc()));
    if (w === 'rueckblicke') queueWrite(w, () => userDoc(w).delete());
    if (w === 'activities') {
      const byYear = {};
      S.activities.forEach(a => { const y = a.date.slice(0, 4); (byYear[y] = byYear[y] || []).push(E.packAct(a)); });
      const years = Object.keys(byYear);
      queueWrite('acts-index', () => userDoc('acts-index').set({ years }));
      years.forEach(y => queueWrite('acts-' + y, () => userDoc('acts-' + y).set({ rows: byYear[y] })));
      (S._knownYears || []).filter(y => !years.includes(y)).forEach(y => queueWrite('acts-' + y, () => userDoc('acts-' + y).delete()));
      S._knownYears = years;
    }
  });
}

async function loadStored() {
  if (!CAP.db) throw new Error('server unreachable');
  const [p, plan, ck, chat, idx, gm, single, kraft] = await Promise.all(['profile', 'plan', 'checkins', 'chat', 'acts-index', 'garmin', 'einheiten', 'kraft'].map(n => userDoc(n).get()));
  S.garmin = gm.exists ? gm.data() : null;
  if (!S.booted) { // all this is only edited here: a reload after a sync must not undo what is not saved yet
    if (p.exists) S.profile = Object.assign({}, DEFAULT_PROFILE, p.data().profile || {});
    S.plan = plan.exists ? plan.data().plan : null;
    S.single = { weeks: [] }; if (single.exists) (single.data().days || []).forEach(d => singleWeek(d.date).days.push(d));
    S.kraft = kraft.exists ? (kraft.data().items || []) : [];
    S.checkins = ck.exists ? (ck.data().items || []) : [];
    loadChats(chat.exists ? chat.data() : null);
  }
  const years = idx.exists ? (idx.data().years || []) : [];
  S._knownYears = years;
  const docs = await Promise.all(years.map(y => userDoc('acts-' + y).get()));
  S.activities = [];
  docs.forEach(d => { if (d.exists) (d.data().rows || []).forEach(r => S.activities.push(E.unpackAct(r))); });
  S.activities.sort((a, b) => (a.start || a.date) < (b.start || b.date) ? -1 : 1);
}

function setSync(t) { const el = $('#sync'); if (el) el.textContent = t; }
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3800); }

// ------------------------------------------------------------ capabilities
async function initCapabilities() {
  if (!window.claude || !window.claude.use) return;
  const [db, user, sample, downloads] = await Promise.all(['db', 'user', 'sample', 'downloads'].map(n => window.claude.use(n).catch(() => null)));
  CAP.sample = sample; CAP.downloads = downloads;
  if (sample && sample.limits) { try { const l = await sample.limits(); CAP.tools = !!(l && l.tools); } catch (e) { CAP.tools = false; } }
  if (db && user) {
    const uid = await user.id().catch(() => null);
    if (uid) { CAP.db = db; CAP.uid = uid; }
  }
}

// ------------------------------------------------------------ charts (inline SVG)
function niceMax(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

/** Charts are drawn in real pixels once their width is known (bindChart), so that text and lines keep their size on every screen */
const DRAW = {};
const chartBox = (id, H, draw) => { DRAW[id] = draw; return `<div class="chart" data-chart="${id}" style="height:${H}px"><div class="tip" hidden></div></div>`; };
/** Labels under a chart: the last one always, before it only those with enough room. ticks: [{ x, t }] */
function tickTexts(ticks, W, H) {
  let next = Infinity;
  return ticks.filter(k => k.t).reverse().map(k => { const x = Math.min(k.x, W - 20); if (next - x < 48) return ''; next = x; return `<text x="${x}" y="${H - 6}" text-anchor="middle">${esc(k.t)}</text>`; }).join('');
}
/** Line chart: series share one y-axis. rows: [{label, values:{key:val}}] */
function lineChart(id, rows, series, opts = {}) {
  const legend = series.length > 1 ? `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '', H = opts.h || 220;
  return legend + chartBox(id, H, W => lineSvg(rows, series, opts, W, H));
}
function lineSvg(rows, series, opts, W, H) {
  const L = 34, R = 12, T = 12, B = 24;
  const vals = rows.flatMap(r => series.map(s => r[s.key])).filter(v => v != null);
  const max = niceMax(Math.max(...vals, 1)), min = 0;
  const x = i => L + (W - L - R) * (rows.length > 1 ? i / (rows.length - 1) : 0.5);
  const y = v => T + (H - T - B) * (1 - (v - min) / (max - min));
  const ticks = [0, max / 2, max];
  let g = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)" stroke-width="1"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${fmtNum(t)}</text>`).join('');
  const xt = tickTexts(rows.map((r, i) => ({ x: x(i), t: r.tick })), W, H);
  const paths = series.map(s => {
    const d = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r[s.key]).toFixed(1)}`).join('');
    const area = s.area ? `<path d="${d}L${x(rows.length - 1)},${y(0)}L${x(0)},${y(0)}Z" fill="${s.color}" opacity=".10"/>` : '';
    const li = rows.length - 1;
    return `${area}<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/><circle cx="${x(li)}" cy="${y(rows[li][s.key])}" r="4" fill="${s.color}" stroke="var(--surface)" stroke-width="2"/>`;
  }).join('');
  const baseline = `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--axis)"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || '')}">${g}${baseline}${xt}${paths}<line class="xh" x1="0" x2="0" y1="${T}" y2="${H - B}" stroke="var(--ink-2)" stroke-dasharray="3 3" visibility="hidden"/></svg>`;
}

/** Bar chart; rows [{label, v, tick, color?, tip}] */
const barChart = (id, rows, opts = {}) => chartBox(id, opts.h || 180, W => barSvg(rows, opts, W, opts.h || 180));
function barSvg(rows, opts, W, H) {
  const L = 34, R = 8, T = 10, B = 24;
  const hasNeg = rows.some(r => r.v < 0);
  const maxAbs = niceMax(Math.max(...rows.map(r => Math.abs(r.v)), 1));
  const min = hasNeg ? -maxAbs : 0, max = maxAbs;
  const y = v => T + (H - T - B) * (1 - (v - min) / (max - min));
  const bw = (W - L - R) / rows.length;
  const ticks = hasNeg ? [min, 0, max] : [0, max / 2, max];
  let g = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${fmtNum(t)}</text>`).join('');
  const bars = rows.map((r, i) => {
    const x0 = L + i * bw + 1, w = Math.max(2, bw - 2);
    const y0 = y(Math.max(0, r.v)), h = Math.abs(y(r.v) - y(0));
    const rad = Math.min(4, w / 2, h);
    const up = r.v >= 0;
    const d = h < 0.5 ? '' : up
      ? `M${x0},${y0 + h}V${y0 + rad}Q${x0},${y0} ${x0 + rad},${y0}H${x0 + w - rad}Q${x0 + w},${y0} ${x0 + w},${y0 + rad}V${y0 + h}Z`
      : `M${x0},${y(0)}V${y(0) + h - rad}Q${x0},${y(0) + h} ${x0 + rad},${y(0) + h}H${x0 + w - rad}Q${x0 + w},${y(0) + h} ${x0 + w},${y(0) + h - rad}V${y(0)}Z`;
    return `<path d="${d}" fill="${r.color || 'var(--s1)'}"/>`;
  }).join('') + tickTexts(rows.map((r, i) => ({ x: L + (i + 0.5) * bw, t: r.tick })), W, H);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.label || '')}">${g}${bars}<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="var(--axis)"/></svg>`;
}

const CHART_DATA = {};
function bindChart(id, rows, fmt, n) {
  const el = document.querySelector(`[data-chart="${id}"]`); if (!el) return;
  const tip = el.querySelector('.tip'), L = 34, R = id.startsWith('bar') ? 8 : 12;
  let W = 0, xh = null;
  const draw = () => {
    if (!el.clientWidth || el.clientWidth === W) return;
    W = el.clientWidth; tip.hidden = true;
    const old = el.querySelector('svg'); if (old) old.remove();
    el.insertAdjacentHTML('afterbegin', DRAW[id](W)); xh = el.querySelector('.xh');
  };
  draw(); new ResizeObserver(draw).observe(el);
  const move = ev => {
    const r = el.getBoundingClientRect();
    const px = (ev.clientX - r.left) / r.width * W;
    let i;
    if (n === 'bar') i = Math.floor((px - L) / ((W - L - R) / rows.length));
    else i = Math.round((px - L) / (W - L - R) * (rows.length - 1));
    if (i < 0 || i >= rows.length) { tip.hidden = true; if (xh) xh.setAttribute('visibility', 'hidden'); return; }
    const xpos = n === 'bar' ? L + (i + 0.5) * (W - L - R) / rows.length : L + (W - L - R) * i / Math.max(1, rows.length - 1);
    if (xh) { xh.setAttribute('x1', xpos); xh.setAttribute('x2', xpos); xh.setAttribute('visibility', 'visible'); }
    tip.innerHTML = fmt(rows[i]);
    tip.hidden = false;
    const left = xpos / W * r.width;
    tip.style.left = Math.min(Math.max(left, 70), r.width - 70) + 'px';
    tip.style.top = '14px';
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerleave', () => { tip.hidden = true; if (xh) xh.setAttribute('visibility', 'hidden'); });
}
// ------------------------------------------------------------ helpers for workouts
function zonesNow() { return S.derived && S.derived.zones; }
function stepsHtml(dsl, rp) {
  const z = zonesNow();
  let steps; try { steps = E.parseWorkout(dsl); } catch (e) { return `<p class="small" style="color:var(--bad)">${esc(e.message)}</p>`; }
  const line = s => {
    const r = E.resolveTarget(s.target, z, rp);
    const chip = s.target.type === 'zone' ? `<span class="zchip z${s.target.zone}">Z${s.target.zone}</span>` : s.target.type === 'rp' ? `<span class="zchip" style="background:var(--accent);color:var(--accent-ink)">RP</span>` : `<span class="zchip" style="background:var(--ink-2)">P</span>`;
    const dur = s.dur.type === 'open' ? 'bis Lap' : s.dur.type === 'distance' ? (s.dur.value >= 1000 ? fmtNum(s.dur.value / 1000, s.dur.value % 1000 ? 1 : 0) + ' km' : s.dur.value + ' m') : (s.dur.value < 120 && s.dur.value % 60 ? s.dur.value + ' s' : fmtNum(s.dur.value / 60, s.dur.value % 60 ? 1 : 0) + ' min');
    const lab = { warmup: 'Einlaufen', cooldown: 'Auslaufen', recovery: 'Pause', active: 'Laufen' }[s.intensity];
    return `${chip}<span><b>${dur}</b> ${lab}${r ? ` <span class="mono small ink2">${E.fmtPace(r.fast)}–${E.fmtPace(r.slow)}</span>` : ''}</span>`;
  };
  return `<ul class="steps">${steps.map(s => s.kind === 'repeat'
    ? `<li><span class="zchip" style="background:var(--surface-2);color:var(--ink);border:1px solid var(--line)">${s.count}×</span><span class="stack" style="gap:4px">${s.steps.map(x => `<span class="row" style="gap:8px;flex-wrap:nowrap">${line(x)}</span>`).join('')}</span></li>`
    : `<li>${line(s)}</li>`).join('')}</ul>`;
}
/** Details of an activity from Intervals.icu, loaded once per start time */
const DETAILS = {};
const hasDetails = a => !!(a && a.start && (a.source === 'intervals' || a.source === 'garmin') && srv() && srv().connections.quelle); // older ones loaded from Garmin are found by their start time too
function details(start) {
  const d = DETAILS[start] || (DETAILS[start] = { data: null, load: api('/api/quelle/aktivitaet?start=' + encodeURIComponent(start)).then(j => (d.data = j)) });
  d.load.catch(() => { delete DETAILS[start]; }); // the next look tries again
  return d;
}
/** The way as a line, behind it faintly the map. ratio = width to height of the picture, tiles = how many pieces of the map side by side */
function trackSvg(track, ratio, tiles) {
  const { pts, map } = track || {}, P = (pts || []).filter(Boolean); if (!P.length) return '';
  const w = Math.max(...P.map(p => p[0])), h = Math.max(...P.map(p => p[1]));
  let pen = false; const d = pts.map(p => { if (!p) { pen = false; return ''; } const c = (pen ? 'L' : 'M') + p[0] + ' ' + p[1]; pen = true; return c; }).join('');
  const VH = Math.max(h, w / ratio) * 1.25, VW = VH * ratio, vx = (w - VW) / 2, vy = (h - VH) / 2;
  const z = Math.min(17, Math.max(3, Math.round(Math.log2(tiles / (VW * map.k))))), n = 2 ** z, t = 1 / n / map.k, col = x => Math.floor((map.x + x * map.k) * n), row = y => Math.floor((map.y + y * map.k) * n);
  let img = '';
  for (let x = col(vx); x <= col(vx + VW); x++) for (let y = row(vy); y <= row(vy + VH); y++) if (x >= 0 && y >= 0 && x < n && y < n)
    img += `<image href="/api/karte?z=${z}&amp;x=${x}&amp;y=${y}" x="${((x / n - map.x) / map.k).toFixed(1)}" y="${((y / n - map.y) / map.k).toFixed(1)}" width="${(t + 1).toFixed(1)}" height="${(t + 1).toFixed(1)}" onerror="this.remove()"/>`;
  return `<figure class="track"><svg viewBox="${vx.toFixed(1)} ${vy.toFixed(1)} ${VW.toFixed(1)} ${VH.toFixed(1)}" role="img" aria-label="Strecke"><g class="map">${img}</g><path class="edge" d="${d}"/><path d="${d}"/><circle cx="${P[0][0]}" cy="${P[0][1]}" r="${(VH / 55).toFixed(1)}"/></svg><figcaption><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></figcaption></figure>`;
}
/** Today's run instead of today's plan; a ride or other training looks the same and stands below */
function doneHero(runs, planned) {
  const a = runs.reduce((x, y) => y.distance > x.distance ? y : x), d = hasDetails(a) ? details(a.start) : null, s = (d && d.data && d.data.summary) || {};
  if (d && !d.data && !d.shown) { d.shown = true; d.load.then(() => { if (S.tab === 'heute' && !typing()) render(); }, () => {}); }
  const kv = (k, v, u = '') => v ? `<div><span class="eyebrow">${k}</span><span class="v num">${v}${u ? `<small>${u}</small>` : ''}</span></div>` : '';
  const run = a.sport === 'run', speed = a.distance && a.duration ? a.distance / a.duration : 0, title = planned ? planned.day.title : a.name || SPORT_DE[a.sport] || a.sport, track = d && d.data ? trackSvg(d.data.track, 1.3, 2) : '';
  return `<div class="wk-hero done ${track ? 'with-track' : ''}">
      <div class="eyebrow">Heute · ${esc(fmtDate(TODAY, { weekday: 'long', day: 'numeric', month: 'long' }) + (run ? '' : ' · ' + (SPORT_DE[a.sport] || a.sport)))}</div>
      <div class="row"><h2>${esc(title)}</h2><span class="pill good">erledigt</span></div>
      <div class="done-stats">${kv('Distanz', a.distance ? fmtNum(a.distance / 1000, 2) : '', 'km')}${kv('Zeit', a.duration ? E.fmtTime(a.duration) : '')}${run ? kv('Ø Pace', speed ? E.fmtPace(1000 / speed) : '', '/km') : kv('Ø Tempo', speed ? fmtNum(speed * 3.6, 1) : '', 'km/h')}${kv('Ø Puls', a.hr ? Math.round(a.hr) : '', 'bpm')}${kv('Ø Kadenz', s.avg_cadence ? Math.round(s.avg_cadence) : '', run ? 'spm' : 'rpm')}${kv('Ø Leistung', !run && s.avg_power_w ? Math.round(s.avg_power_w) : '', 'W')}${kv('Anstieg', s.total_ascent_m ? Math.round(s.total_ascent_m) : '', 'm')}</div>
      ${track}
      ${runs.length > 1 ? `<p class="small" style="opacity:.8">Heute ${runs.length} Läufe, zusammen ${fmtNum(runs.reduce((n, x) => n + x.distance, 0) / 1000, 1)} km. Hier steht der längste.</p>` : ''}
      <div class="row"><button class="btn primary" data-act="open-act" data-start="${esc(a.start || '')}" data-date="${a.date}">Workout anzeigen</button><button class="btn" data-act="act-coach" data-start="${esc(a.start || '')}" data-date="${a.date}" ${CAP.sample ? '' : 'disabled'}>Mit Coach besprechen</button></div></div>`;
}
const talkButton = a => `<button class="btn" data-act="act-coach" data-start="${esc(a.start || '')}" data-date="${a.date}" ${CAP.sample ? '' : 'disabled'}>Mit Coach besprechen</button>`;
function actValues(a) {
  const km = a.distance / 1000;
  return [km ? fmtNum(km, 2) + ' km' : '', E.fmtTime(a.duration), !km || !a.duration ? '' : a.sport === 'run' ? E.fmtPace(a.duration / km) + '/km' : a.sport === 'bike' ? fmtNum(km / a.duration * 3600, 1) + ' km/h' : '', a.hr ? Math.round(a.hr) + ' bpm' : ''].filter(Boolean).join(' · ');
}
function doneFor(date) {
  return S.activities.filter(a => a.date === date && a.sport === 'run');
}
// Sessions outside of a plan (created by the coach) sit in weeks like those of a plan, so every plan function works on both.
const singleDays = () => S.single.weeks.flatMap(w => w.days).sort((a, b) => a.date < b.date ? -1 : 1);
function singleWeek(date) {
  const start = E.isoDate(E.mondayOf(date));
  let w = S.single.weeks.find(x => x.start === start);
  if (!w) { w = { start, single: true, days: [] }; S.single.weeks.push(w); }
  return w;
}
// Strength sessions stand next to the runs: one per day, no km, never sent to Intervals.icu or the watch
const kraftOn = date => S.kraft.find(k => k.date === date);
function setKraft(date, f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(E.parseDate(date))) throw new Error('Datum als YYYY-MM-DD angeben');
  const old = kraftOn(date) || { title: 'Krafttraining', min: 40, notes: '' }, min = Math.round(Number(f.min ?? old.min));
  if (!(min >= 5 && min <= 240)) throw new Error('Dauer zwischen 5 und 240 Minuten angeben');
  const k = { date, title: String(f.title || old.title).slice(0, 60), min, notes: String(f.notes ?? old.notes).slice(0, 1500) };
  S.kraft = S.kraft.filter(x => x.date !== date).concat([k]).sort((a, b) => a.date < b.date ? -1 : 1);
  return k;
}
function removeKraft(date) {
  if (!kraftOn(date)) throw new Error('An diesem Tag ist kein Krafttraining geplant');
  S.kraft = S.kraft.filter(x => x.date !== date);
}
const plannedOn = date => E.planDayByDate(S.plan, date) || E.planDayByDate(S.single, date);
const plannedDays = () => (S.plan ? S.plan.weeks.flatMap(w => w.days) : []).concat(singleDays()).sort((a, b) => a.date < b.date ? -1 : 1);
const rpPace = () => S.plan ? S.plan.rpPace : null;
const weekName = w => w.single ? 'einzelne Einheit' : `${w.phaseLabel}, Woche ${w.index}`;
function annotate() { if (S.plan) E.annotatePlan(S.plan, zonesNow()); S.single.rpPace = rpPace(); E.annotatePlan(S.single, zonesNow()); }
function latestCheckin() { return S.checkins.length ? S.checkins[S.checkins.length - 1] : null; }
function tsbState(t) { return t > 5 ? ['good', 'frisch'] : t >= -10 ? ['neutral', 'ausgeglichen'] : t >= -30 ? ['warn', 'produktiv belastet'] : ['bad', 'hohe Ermüdung']; }
function acwrState(a) { return a == null ? ['neutral', 'zu wenig Daten'] : a < 0.8 ? ['warn', 'unter Gewohnheit'] : a <= 1.3 ? ['good', 'im Rahmen'] : a <= 1.5 ? ['warn', 'erhöht'] : ['bad', 'Sprung zu groß']; }

// ------------------------------------------------------------ view: Heute
function viewHeute() {
  const D = S.derived, m = D.metrics, z = D.zones;
  const planToday = plannedOn(TODAY), next = plannedDays().find(d => d.date > TODAY);
  const ck = latestCheckin(); const ckToday = ck && ck.date === TODAY ? ck : null;
  const rd = ckToday ? E.readiness(ckToday, m, S.profile.restHR) : null;
  const done = doneFor(TODAY), kraftToday = kraftOn(TODAY);
  let hero;
  if (done.length) hero = doneHero(done, planToday);
  else if (planToday) {
    const d = planToday.day;
    hero = `<div class="wk-hero"><span class="lanes"></span>
      <div class="eyebrow">Heute · ${esc(fmtDate(TODAY, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(weekName(planToday.week))}</div>
      <h2>${esc(d.title)}</h2>
      <div class="row small" style="gap:14px"><span class="mono">≈ ${fmtNum(d.estKm, 1)} km</span><span class="mono">≈ ${d.estMin} min</span></div>
      ${stepsHtml(d.dsl, rpPace())}
      ${d.notes ? `<p class="small" style="opacity:.8">${esc(d.notes)}</p>` : ''}
      <div class="row"><button class="btn primary" data-act="open-day" data-date="${d.date}">Details &amp; Export</button><button class="btn" data-act="coach-open">Mit Coach anpassen</button></div></div>`;
  } else if (S.plan || next) {
    hero = `<div class="wk-hero"><span class="lanes"></span><div class="eyebrow">Heute · ${esc(fmtDate(TODAY, { weekday: 'long', day: 'numeric', month: 'long' }))}</div><h2>${S.plan ? 'Ruhetag' : 'Heute nichts geplant'}</h2>
      ${next ? `<p style="opacity:.85">Nächste Einheit: <b>${esc(next.title)}</b> · ${esc(fmtDate(next.date))}</p>` : ''}
      ${next ? `<div class="row"><button class="btn" data-act="open-day" data-date="${next.date}">Nächste Einheit ansehen</button></div>` : ''}</div>`;
  } else {
    hero = `<div class="wk-hero"><span class="lanes"></span><div class="eyebrow">Noch kein Plan</div><h2>Was möchtest du laufen?</h2>
      <p style="opacity:.85">Lass dir einen Trainingsplan erstellen oder bitte den Coach um eine einzelne Einheit.</p>
      <div class="row"><button class="btn primary" data-act="goto" data-tab="plan">Plan erstellen</button><button class="btn" data-act="coach-workout">Einzelne Einheit</button></div></div>`;
  }
  const readinessCard = `<div class="card readiness">
      <div class="card-h" style="margin:0"><h3>Tagesform</h3>${rd ? `<span class="pill ${rd.level === 'go' ? 'good' : rd.level === 'caution' ? 'warn' : 'bad'}">${rd.level === 'go' ? 'bereit' : rd.level === 'caution' ? 'vorsichtig' : 'erholen'}</span>` : ''}</div>
      ${rd ? `<div class="gauge"><span class="v num">${rd.score}</span><span class="muted">/ 100</span></div>
        <div class="meter"><i style="width:${rd.score}%;background:var(--${rd.level === 'go' ? 'good' : rd.level === 'caution' ? 'warn' : 'bad'})"></i></div>
        <p>${esc(rd.advice)}</p>`
      : `<p class="ink2">Noch kein Check-in heute.</p>`}
      <div class="row"><button class="btn ${rd ? '' : 'dark'}" data-act="checkin">${rd ? 'Check-in ändern' : 'Check-in machen'}</button></div>
    </div>`;
  const [tc, tl] = tsbState(m.tsb), [ac, al] = acwrState(m.acwr);
  const metrics = `<div class="metrics">
      <div class="metric"><span class="eyebrow">VO₂max</span><span class="v">${D.vdot ? fmtNum(D.vdot, 1) : '–'}</span></div>
      <div class="metric"><span class="eyebrow">Fitness (CTL)</span><span class="v">${fmtNum(m.ctl)}</span></div>
      <div class="metric"><span class="eyebrow">Ermüdung (ATL)</span><span class="v">${fmtNum(m.atl)}</span></div>
      <div class="metric"><span class="eyebrow">Form (TSB)</span><span class="v">${m.tsb > 0 ? '+' : ''}${fmtNum(m.tsb)}</span><span><span class="pill ${tc}">${tl}</span></span></div>
      <div class="metric"><span class="eyebrow">Akut : chronisch</span><span class="v">${m.acwr == null ? '–' : fmtNum(m.acwr, 2)}</span><span><span class="pill ${ac}">${al}</span></span></div>
      <div class="metric"><span class="eyebrow">Letzte 7 Tage</span><span class="v">${fmtNum(m.km7)}<small>km</small></span><span class="d">Ø 4 Wochen ${fmtNum(m.kmWeekAvg4)} km · Ø 12 Wo. ${fmtNum(m.kmWeekAvg12)} km</span></div>
    </div>`;
  const ser = D.series.slice(-120);
  const rows = ser.map((d, i) => ({ date: d.date, ctl: d.ctl, atl: d.atl, tsb: d.tsb, tick: (i % 30 === 0 || i === ser.length - 1) ? fmtDate(d.date, { day: '2-digit', month: '2-digit' }) : '' }));
  CHART_DATA.fit = rows;
  const fitChart = `<div class="card"><div class="card-h"><h3>Fitness &amp; Ermüdung</h3><span class="small muted">120 Tage</span></div>
      ${lineChart('fit', rows, [{ key: 'ctl', name: 'Fitness (CTL)', color: 'var(--s1)', area: true }, { key: 'atl', name: 'Ermüdung (ATL)', color: 'var(--s2)' }], { label: 'Verlauf CTL und ATL' })}
      <div class="eyebrow" style="margin-top:12px">Form (TSB)</div>
      ${barChart('bar-tsb', rows.map(r => ({ v: r.tsb, tick: r.tick, color: r.tsb >= 0 ? 'var(--z2)' : 'var(--line-strong)', date: r.date })), { h: 110, label: 'Form TSB' })}
    </div>`;
  const zoneCard = z ? zonesCard(D) : `<div class="card"><h3>Zonen</h3><p class="ink2">Noch keine Bestleistung eingetragen.</p><div class="row" style="margin-top:10px"><button class="btn" data-act="goto" data-tab="daten">Bestleistung eintragen</button></div></div>`;
  const wk = D.weekly;
  const wkRows = wk.map((w, i) => ({ v: w.km, tick: i % 2 === 0 || i === wk.length - 1 ? fmtDate(w.week, { day: '2-digit', month: '2-digit' }) : '', color: i === wk.length - 1 ? 'var(--accent)' : 'var(--s1)', w }));
  CHART_DATA.wk = wkRows;
  const weekCard = `<div class="card"><div class="card-h"><h3>Wochenumfang</h3><span class="small muted">km · 16 Wochen</span></div>${barChart('bar-wk', wkRows, { h: 240, label: 'Wochenkilometer' })}</div>`;
  const perfCard = D.perf ? `<div class="card"><div class="card-h"><h3>Leistung &amp; Prognosen</h3></div>
      <div class="metrics" style="margin-bottom:12px">
        <div class="metric"><span class="eyebrow">Schwellenpace</span><span class="v num" id="threshold" style="font-size:1.6rem">${E.fmtPace(D.zones.anchors.lt2Pace)}<small>/km</small></span><span class="d">Tempo, das du etwa eine Stunde halten kannst.</span></div>
                <div class="metric">${D.vo2Source === 'garmin'
          ? `<span class="eyebrow">VO₂max</span><span class="v num" style="font-size:1.6rem">${fmtNum(D.vdot, 1)}</span>`
          : `<span class="eyebrow">VDOT</span><span class="v num" style="font-size:1.6rem">${fmtNum(D.vdot, 1)}</span><span class="d">Leistungsindex nach Jack Daniels aus deinen Bestzeiten. Entspricht ungefähr der VO₂max, die zu diesen Zeiten passt.</span>`}</div>
      </div>
      <div class="tbl-wrap"><table><thead><tr><th>Strecke</th><th class="num">Prognose</th><th class="num">Pace</th></tr></thead><tbody>
      ${D.predictions.map(p => `<tr><td>${esc(E.distLabel(p.distance))}</td><td class="num mono">${E.fmtTime(p.time)}</td><td class="num mono">${E.fmtPace(p.time / (p.distance / 1000))}</td></tr>`).join('')}
      </tbody></table></div></div>` : '';
  const dist = D.dist;
  const distCard = dist && dist.totalSec > 60 ? `<div class="card"><div class="card-h"><h3>Intensitätsverteilung</h3><span class="small muted">28 Tage</span></div>
      <div class="zonebar" style="height:26px">${dist.share.map((s, i) => s > 0.005 ? `<div class="z${i + 1}" style="flex:${s}" title="Z${i + 1}: ${Math.round(s * 100)} %">${s > 0.07 ? `Z${i + 1}` : ''}</div>` : '').join('')}</div>
      <div class="row small" style="margin-top:8px;gap:16px"><span>Unter LT1 <b class="num">${Math.round(dist.low * 100)} %</b></span><span>LT1–Mitte <b class="num">${Math.round(dist.mid * 100)} %</b></span><span>Schwelle und darüber <b class="num">${Math.round(dist.high * 100)} %</b></span></div>
</div>` : '';
  const an = D.analysis;
  const kv = (k, v) => `<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding-block:6px"><span class="ink2">${k}</span><span class="mono">${v}</span></div>`;
  const status = an.recoveryRemaining > 0 ? '<span class="pill warn">Regeneration</span>' : an.detrained ? '<span class="pill warn">Wiedereinstieg</span>' : an.recentBlock ? '<span class="pill good">frischer Block</span>' : '<span class="pill neutral">normal</span>';
  const histCard = `<div class="card"><div class="card-h"><h3>Historie</h3>${status}</div><div>
      ${kv('Letzter Wettkampf', an.lastRace ? `${esc(E.distLabel(an.lastRace.distance))}${an.lastRace.time ? ' · ' + E.fmtTime(an.lastRace.time) : ''} · vor ${an.daysSinceRace} T.` : '–')}
      ${kv('Regeneration offen', an.recoveryRemaining > 0 ? an.recoveryRemaining + ' Tage' : '–')}
      ${kv('Letzter Lauf', an.gapDays == null ? '–' : `vor ${an.gapDays} T.`)}
      ${kv('Längste Pause (6 Wo.)', an.longestGap42 + ' Tage')}
      ${kv('CTL / Max. 90 Tage', `${fmtNum(an.ctl)} / ${fmtNum(an.peakCtl90)}`)}
    </div></div>`;
  if (!S.activities.length && !(S.profile.efforts || []).length) return onboardingHtml();
  return `${S.syncing ? '<div class="banner"><p><span class="spin"></span> Trainingshistorie wird geladen …</p></div>' : ''}
    ${pbCard()}
    ${readinessCard}
    ${hero}
    ${kraftToday ? `<div class="card row" style="justify-content:space-between"><span><span class="eyebrow">Krafttraining heute</span><br><b>${esc(kraftToday.title)}</b> <span class="small mono">${kraftToday.min} min</span></span><button class="btn" data-act="kraft" data-date="${TODAY}">Ansehen</button></div>` : ''}
    ${S.activities.filter(a => a.date === TODAY && a.sport !== 'run').map(a => doneHero([a])).join('')}
    ${metrics}
    <div class="grid g2"><div class="grid charts-l">${weekCard}${distCard}</div>${fitChart}</div>
    <div class="grid g2">${perfCard}${zoneCard}</div>`;
}

/** Neue Bestzeiten (5 km, 10 km, HM, Marathon) aus den Aktivitäten: übernehmen, anpassen oder verwerfen */
let PB = null; // { k, km, time, date } while adjusting
const pbList = () => E.pbCandidates(S.activities, S.profile.efforts, S.profile.pbDismissed);
function pbCard() {
  const list = pbList();
  if (!list.length) return '';
  return `<div class="card stack" style="gap:10px"><div class="card-h" style="margin:0"><h3>Neue Bestzeit erkannt</h3></div>
    ${list.map(c => PB && PB.k === c.act ? `<div class="stack" style="gap:8px;border-top:1px solid var(--line);padding-top:10px">
        <div class="fgrid"><label class="f">Strecke km<input type="text" id="pb-km" data-pb="km" value="${esc(PB.km)}" inputmode="decimal"></label>
        <label class="f">Zeit<input type="text" id="pb-time" data-pb="time" value="${esc(PB.time)}" placeholder="h:mm:ss / mm:ss"></label>
        <label class="f">Datum<input type="date" id="pb-date" data-pb="date" value="${esc(PB.date)}" max="${E.isoDate(new Date())}"></label></div>
        <div class="row"><button class="btn dark" data-act="pb-save" data-k="${esc(c.act)}">Speichern</button><button class="btn ghost" data-act="pb-cancel">Abbrechen</button></div></div>`
      : `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:10px">
        <span><b>${esc(E.distLabel(c.distance))} in <span class="mono">${E.fmtTime(c.time)}</span></b> <span class="small muted">${esc(fmtDate(c.date))} · ${esc(c.name || 'Lauf')} · gemessen ${fmtNum(c.actDistance / 1000, 2)} km</span></span>
        <span class="row"><button class="btn dark small" data-act="pb-accept" data-k="${esc(c.act)}">Übernehmen</button><button class="btn small" data-act="pb-edit" data-k="${esc(c.act)}">Anpassen</button><button class="btn ghost small" data-act="pb-dismiss" data-k="${esc(c.act)}">Verwerfen</button></span></div>`).join('')}
  </div>`;
}
function pbTake(k, distance, time, date) {
  const c = pbList().find(x => x.act === k); if (!c) return;
  S.profile.efforts = (S.profile.efforts || []).concat([{ distance, time, date: date || c.date, source: 'pb', act: c.act }]);
  PB = null; derive(); save('profile'); render(); toast('Bestzeit gespeichert');
}

function onboardingHtml() {
  const sv = srv(), c = (sv && sv.connections) || {};
  if (S.syncing) return `<section class="card stack" style="gap:12px;padding:24px"><h2><span class="spin"></span> Trainingshistorie wird geladen</h2></section>`;
  return `<section class="card stack" style="gap:16px;padding:24px"><span class="eyebrow">Start</span><h2>Trainingshistorie verbinden</h2>
    <div class="stack" style="max-width:520px">
      ${sv && !c.quelle ? gmConnectHtml() : ''}
      ${sv && c.quelle ? `<div class="stack"><b>Intervals.icu</b><button class="btn primary" data-act="gm-sync" ${GM.busy ? 'disabled' : ''}>${GM.busy ? '<span class="spin"></span> lädt …' : 'Synchronisieren'}</button></div>` : ''}
    </div></section>`;
}

function zonesCard(D) {
  const z = D.zones, a = z.anchors;
  const widths = z.widths.slice(); widths[0] = z.zones[0].speedHigh * 0.14; // Z1 has no lower bound; draw a representative slice
  const tot = widths.reduce((s, w) => s + w, 0);
  const src = S.profile.lt1Pace || S.profile.lt2Pace ? 'aus deinen Schwellenwerten' : 'geschätzt aus Bestleistungen';
  return `<div class="card"><div class="card-h"><h3>Pace-Zonen</h3><span class="small mono ink2">LT1 ${E.fmtPace(a.lt1Pace)} · Schwelle ${E.fmtPace(a.lt2Pace)}</span></div>
    <div class="zonebar" aria-hidden="true">${z.zones.map((q, i) => `<div class="z${i + 1}" style="flex:${Math.max(widths[i] / tot, 0.04)}">${q.id}</div>`).join('')}</div>
    <div class="tbl-wrap" style="margin-top:10px"><table><thead><tr><th>Zone</th><th class="num">Pace /km</th></tr></thead><tbody>
    ${z.zones.map((q, i) => `<tr><td><span class="zchip z${i + 1}">${q.id}</span> ${esc(q.name)}</td><td class="num mono">${q.paceSlow ? `${E.fmtPace(q.paceFast)}–${E.fmtPace(q.paceSlow)}` : `langsamer als ${E.fmtPace(q.paceFast)}`}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="small muted" style="margin-top:8px">Zonen ${src}. Die Grenzen sind Richtwerte, keine exakten Schwellen.</p>
    </div>`;
}
// ------------------------------------------------------------ view: Plan
const W = { dist: '10k', customKm: '', date: E.isoDate(E.addDays(TODAY, 77)), target: '', start: TODAY, name: '', wish: '', mode: 'base', showPast: false, confirmNew: false };
const MODE_INFO = { easy: ['Locker', 'Fit bleiben, Spaß am Laufen. Weniger Umfang, eine harte Einheit pro Woche.'], base: ['Base', 'Solider Aufbau auf deinem Niveau. Zwei Qualitätseinheiten, Umfang leicht über deinem Schnitt.'], allin: ['All-in', 'Bestzeit-Modus. Mehr Kilometer und Lauftage, schnellere Steigerung – braucht Zeit und Erholung.'] };
const AV_LABEL = { none: 'Keine', little: 'Wenig', much: 'Viel' };

function goalFromWizard() {
  const distance = W.dist === 'custom' ? (parseFloat(String(W.customKm).replace(',', '.')) || 10) * 1000 : E.DISTANCES[W.dist];
  const tt = W.target ? E.parseRaceTime(W.target, distance) : null;
  const targetTime = tt && isFinite(tt) && tt > 0 ? tt : null;
  return { distance, raceDate: W.date, startDate: W.start || TODAY, targetTime, mode: targetTime ? null : W.mode, name: W.name || E.distLabel(distance) };
}
function wizardValid() {
  if (!W.date || W.date <= (W.start || TODAY)) return 'Das Wettkampfdatum muss nach dem Startdatum liegen.';
  if (E.daysBetween(W.start || TODAY, W.date) > 7 * 30) return 'Maximal 30 Wochen Planlänge.';
  if (W.target && !(goalFromWizard().targetTime > 0)) return 'Zielzeit bitte als h:mm:ss oder mm:ss.';
  return null;
}

// wishes for "Mit Coach anpassen": they open the chat with this text, to be changed or sent
const ADJUST = [['Mehr Umfang', 'Erhöhe den Umfang des ganzen Plans um 10 %.'], ['Weniger Umfang', 'Verringere den Umfang des ganzen Plans um 10 %.'], ['Anspruchsvoller', 'Mach die Qualitätseinheiten im ganzen Plan anspruchsvoller.'],
  ['Andere Lauftage', 'Plane ab jetzt mit 5 Lauftagen pro Woche.'], ['Krafttraining dazu', 'Ergänze im ganzen Plan zweimal pro Woche Krafttraining.'], ['Eigener Wunsch', 'Ändere meinen Plan: ']];
function viewPlan() {
  if (!S.plan) return wizardHtml();
  const P = S.plan, z = zonesNow();
  const daysTo = E.daysBetween(TODAY, P.goal.raceDate);
  const curIdx = P.weeks.findIndex(w => TODAY >= w.start && TODAY < E.isoDate(E.addDays(w.start, 7)));
  const weeks = P.weeks.map((w, i) => ({ w, i })).filter(({ w, i }) => W.showPast || i >= curIdx || curIdx < 0);
  const hiddenCount = P.weeks.length - weeks.length;
  return `<section class="card"><div class="card-h"><div class="stack" style="gap:4px"><span class="eyebrow">${P.source === 'template' ? 'Plan · Vorlage' : P.source === 'ai' ? 'Plan · KI' : 'Plan · Engine'}${P.modeLabel ? ' · ' + esc(P.modeLabel) : ''} · erstellt ${esc(fmtDate(P.createdAt.slice(0, 10), { day: '2-digit', month: '2-digit', year: 'numeric' }))}</span>
    <h2>${esc(P.goal.name)} · ${esc(fmtDate(P.goal.raceDate, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }))}</h2>
    ${P.template ? (/^https?:\/\//.test(P.template.url || '') ? `<a class="small" href="${esc(P.template.url)}" target="_blank" rel="noopener">${esc(P.template.title)}</a>` : `<span class="small">${esc(P.template.title)}</span>`) : ''}
    ${P.references?.length ? `<span class="small muted">Referenzen: ${P.references.map(r => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>`).join(' · ')}</span>` : ''}</div>
    <div class="row"><button class="btn primary" data-act="adjust" aria-expanded="${!!W.adjust}" ${CAP.sample && !S.coachBusy ? '' : 'disabled'}>Mit Coach anpassen</button><button class="btn" data-act="export-plan" ${CAP.downloads ? '' : 'disabled'}>Ganzen Plan exportieren</button>
    ${W.confirmNew ? `<button class="btn danger" data-act="new-plan-yes">Plan wirklich verwerfen</button><button class="btn ghost" data-act="new-plan-no">Abbrechen</button>` : `<button class="btn" data-act="new-plan">Neuer Plan</button>`}</div></div>
    ${W.adjust ? `<div class="row adjust">${ADJUST.map(([label], i) => `<button class="btn small" data-act="adjust-go" data-i="${i}">${label}</button>`).join('')}</div>` : ''}
    <div class="metrics" style="margin-bottom:14px">
      <div class="metric"><span class="eyebrow">Noch</span><span class="v">${daysTo >= 0 ? daysTo : '–'}<small>Tage</small></span></div>
      <div class="metric"><span class="eyebrow">Renntempo</span><span class="v num" style="font-size:1.6rem">${E.fmtPace(P.rpPace)}<small>/km</small></span></div>
      <div class="metric"><span class="eyebrow">Prognose heute</span><span class="v num" style="font-size:1.6rem">${P.predicted ? E.fmtTime(P.predicted) : '–'}</span></div>
      <div class="metric"><span class="eyebrow">Umfang</span><span class="v num" style="font-size:1.6rem">${fmtNum(P.volume.startKm)}→${fmtNum(P.volume.peakKm)}<small>km/Wo</small></span></div>
    </div>
    <div class="phasebar">${P.skeleton.phases.map(p => `<div class="ph-${p.id}" style="flex:${p.weeks}" title="${esc(p.name)}: ${p.weeks} Wochen">${esc(p.name)} · ${p.weeks}</div>`).join('')}</div>
    ${P.aiSummary ? `<p class="small ink2" style="margin-top:12px">${esc(P.aiSummary)}</p>` : ''}
  </section>
  ${hiddenCount ? `<button class="btn ghost" data-act="toggle-past">${hiddenCount} vergangene Woche(n) anzeigen</button>` : W.showPast && curIdx > 0 ? `<button class="btn ghost" data-act="toggle-past">Vergangene Wochen ausblenden</button>` : ''}
  <div class="stack" style="gap:14px">${weeks.map(({ w, i }) => weekHtml(w, i === curIdx)).join('')}</div>`;
}

function weekHtml(w, current) {
  const end = E.addDays(w.start, 6);
  const actual = S.activities.filter(a => a.sport === 'run' && a.date >= w.start && a.date <= E.isoDate(end)).reduce((s, a) => s + a.distance / 1000, 0);
  const cells = [], kraft = S.kraft.filter(k => k.date >= w.start && k.date <= E.isoDate(end));
  for (let d = 0; d < 7; d++) {
    const date = E.isoDate(E.addDays(w.start, d));
    const day = w.days.find(x => x.dow === d);
    const done = doneFor(date);
    const isToday = date === TODAY;
    const free = canMove(date) ? ` data-drop="${date}"` : '';
    if (!day) { cells.push(`<div class="day rest ${isToday ? 'today-d' : ''}"${free}><span class="dn">${E.DOW_DE[d]} ${E.parseDate(date).getDate()}.</span><span class="muted small">Ruhetag</span>${done.length ? `<span class="done-mark small">✓ ${fmtNum(done.reduce((s, a) => s + a.distance, 0) / 1000, 1)} km</span>` : ''}</div>`); continue; }
    cells.push(`<button class="day t-${day.type} ${isToday ? 'today-d' : ''}" data-act="open-day" data-date="${date}"${free}${free && ' draggable="true"'}><span class="bar"></span><span class="dn">${E.DOW_DE[d]} ${E.parseDate(date).getDate()}.</span><span class="tt">${esc(day.title)}${day.error ? ' ⚠' : ''}</span><span class="km">${fmtNum(day.estKm, 1)} km${done.length ? ` <span class="done-mark">✓</span>` : ''}</span></button>`);
  }
  return `<article class="week ${current ? 'current' : ''}"><div class="week-h"><b>Woche ${w.index}</b><span class="pill plain ${w.phase === 'taper' ? 'warn' : 'neutral'} ph-${w.phase}">${esc(w.phaseLabel)}${w.down && w.phaseLabel !== 'Entlastung' ? ' · Entlastung' : ''}</span>
    <span class="small muted">${esc(fmtDate(w.start, { day: '2-digit', month: '2-digit' }))}–${esc(fmtDate(end, { day: '2-digit', month: '2-digit' }))}</span>
    <span class="small mono" style="margin-left:auto">geplant ${fmtNum(w.estKm)} km${actual > 0 ? ` · gelaufen ${fmtNum(actual)} km` : ''}</span>
    ${E.isoDate(end) >= TODAY ? `<button class="btn ghost small" data-act="week-coach" data-week="${w.index}" ${CAP.sample && !S.coachBusy ? '' : 'disabled'} title="Woche mit dem Coach anpassen">Anpassen</button>` : ''}
    <button class="btn ghost small" data-act="export-week" data-week="${w.index}" ${CAP.downloads ? '' : 'disabled'} title="Woche exportieren">Export</button></div>
    <div class="days">${cells.join('')}</div>
    ${kraft.length ? `<div class="kraft-row"><span class="small muted">Kraft</span>${kraft.map(k => `<button class="btn ghost small" data-act="kraft" data-date="${k.date}">${E.DOW_DE[E.dowMon(k.date)]} ${esc(k.title)} · ${k.min} min</button>`).join('')}</div>` : ''}</article>`;
}

// ------------------------------------------------------------ view: Kalender
const CAL = { month: TODAY.slice(0, 7) };
const SPORT_DE = { run: 'Lauf', bike: 'Rad', swim: 'Schwimmen', other: 'Training' };
function shiftMonth(ym, n) { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function viewKalender() {
  const [y, m] = CAL.month.split('-').map(Number);
  const first = new Date(y, m - 1, 1), last = new Date(y, m, 0);
  const start = E.addDays(first, -((first.getDay() + 6) % 7));
  const end = E.addDays(last, (7 - last.getDay()) % 7);
  const cells = []; let kmDone = 0, kmPlan = 0, nDone = 0;
  for (let d = start; d <= end; d = E.addDays(d, 1)) {
    const date = E.isoDate(d), inMonth = date.slice(0, 7) === CAL.month;
    const pd = plannedOn(date);
    const day = pd && pd.day;
    const acts = S.activities.filter(a => a.date === date);
    const runs = acts.filter(a => a.sport === 'run');
    if (inMonth) { kmDone += runs.reduce((s, a) => s + a.distance / 1000, 0); nDone += acts.length; if (day) kmPlan += day.estKm || 0; }
    const missed = day && date < TODAY && !runs.length;
    const evs = [];
    const free = canMove(date);
    if (day) evs.push(`<button class="ev t-${day.type}" ${free ? 'draggable="true" ' : ''}data-act="open-day" data-date="${date}" title="${esc(day.title)}"><b>${esc(day.title)}</b><span class="mono"><span class="wide">≈ </span>${fmtNum(day.estKm, 1)} km${missed ? '<span class="wide"> · <span style="color:var(--bad)">nicht erledigt</span></span><span class="slim" role="img" aria-label="nicht erledigt" style="color:var(--bad)"> ✗</span>' : ''}</span></button>`);
    const kr = kraftOn(date);
    if (kr) evs.push(`<button class="ev t-kraft" data-act="kraft" data-date="${date}" title="${esc(kr.title)}"><b>${esc(kr.title)}</b><span class="mono">${kr.min} min</span></button>`);
    acts.forEach(a => evs.push(`<button class="ev done" data-act="open-act" data-start="${esc(a.start || '')}" data-date="${a.date}" title="Details: ${esc(a.name || SPORT_DE[a.sport] || a.sport)}"><b>✓ ${esc(a.name || SPORT_DE[a.sport] || a.sport)}</b><span class="mono">${a.distance ? fmtNum(a.distance / 1000, 1) + ' km' : E.fmtTime(a.duration)}${a.distance ? `<span class="wide"> · ${E.fmtTime(a.duration)}${a.sport === 'run' ? ' · ' + E.fmtPace(a.duration / (a.distance / 1000)) + '/km' : ''}</span>` : ''}</span></button>`));
    cells.push(`<div class="cal-d ${inMonth ? '' : 'out'} ${date === TODAY ? 'today-d' : ''} ${evs.length ? '' : 'empty'}"${free ? ` data-drop="${date}"` : ''}><span class="n">${d.getDate()}.</span><div class="evs">${evs.join('')}</div></div>`);
  }
  const title = first.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  return `<section class="card"><div class="card-h"><div class="stack" style="gap:2px"><span class="eyebrow">Kalender</span><h2>${esc(title)}</h2></div>
      <div class="row"><button class="btn" data-act="kraft">+ Krafttraining</button><button class="btn" data-act="cal-prev" aria-label="Vorheriger Monat">←</button><button class="btn" data-act="cal-today">Heute</button><button class="btn" data-act="cal-next" aria-label="Nächster Monat">→</button></div></div>
    <div class="metrics cal-m">
      <div class="metric"><span class="eyebrow">Gelaufen</span><span class="v">${fmtNum(kmDone)}<small>km</small></span></div>
      <div class="metric"><span class="eyebrow">Geplant</span><span class="v">${kmPlan ? fmtNum(kmPlan) : '–'}<small>${kmPlan ? 'km' : ''}</small></span></div>
      <div class="metric"><span class="eyebrow">Aktivitäten</span><span class="v">${nDone}</span></div>
    </div></section>
    <div class="cal-legend"><span><i style="background:var(--z1)"></i>locker</span><span><i style="background:var(--z2)"></i>lang</span><span><i style="background:var(--z4)"></i>Qualität</span><span><i style="background:var(--accent)"></i>Wettkampf</span><span><i style="background:var(--ink-2)"></i>Kraft</span><span><i style="background:var(--good)"></i>erledigt</span>${plannedDays().length ? '<span class="muted drag-hint">Einheiten mit der Maus verschieben</span><span class="muted hold-hint">Zum Verschieben Einheit gedrückt halten</span>' : ''}</div>
    <div class="cal"><div class="cal-h">${E.DOW_DE.map(x => `<span>${x}</span>`).join('')}</div><div class="cal-g">${cells.join('')}</div></div>
    ${S.plan ? '' : '<p class="small muted">Kein Trainingsplan. <button class="btn ghost small" data-act="coach-workout">Einzelne Einheit mit dem Coach anlegen</button><button class="btn ghost small" data-act="goto" data-tab="plan">Plan erstellen</button></p>'}`;
}

// ------------------------------------------------------------ Aktivität im Detail
let ACT = null; // { start, date, data, err, loading }
function actHost() { let el = $('#act-overlay'); if (!el) { el = document.createElement('div'); el.id = 'act-overlay'; document.body.appendChild(el); } return el; }
async function openAct(start, date) {
  const a = S.activities.find(x => x.start === start) || null;
  ACT = { start, date, act: a, data: null, err: null, loading: hasDetails(a) };
  renderAct();
  if (!ACT.loading) return;
  try {
    const j = await details(start).load;
    if (ACT && ACT.start === start) { ACT.data = j; ACT.loading = false; renderAct(); }
  } catch (e) { if (ACT && ACT.start === start) { ACT.err = e.message; ACT.loading = false; renderAct(); } }
}
/** compact SVG line chart with its own y-range; xs in seconds. Its values can be read with mouse, finger or arrow keys, see readCurves */
let CURVES = [], READ = null; // drawn curves; moment being read in seconds
function miniChart(pts, o) {
  const P = pts.filter(p => p.y != null && isFinite(p.y));
  if (P.length < 3) return '';
  const W = 680, H = o.h || 150, L = 44, R = 8, T = 8, B = 22;
  let lo = Math.min(...P.map(p => p.y)), hi = Math.max(...P.map(p => p.y));
  if (o.clip) { const ys = P.map(p => p.y).sort((a, b) => a - b); lo = ys[Math.floor(ys.length * 0.02)]; hi = ys[Math.ceil(ys.length * 0.98) - 1]; }
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const x0 = P[0].x, x1 = P[P.length - 1].x || 1;
  const X = x => L + (x - x0) / (x1 - x0 || 1) * (W - L - R);
  const Y = y => { const v = Math.min(hi, Math.max(lo, y)); const f = (v - lo) / (hi - lo); return o.invert ? T + f * (H - T - B) : H - B - f * (H - T - B); };
  const d = P.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join('');
  const area = o.area ? `<path d="${d}L${X(x1).toFixed(1)} ${H - B}L${X(x0).toFixed(1)} ${H - B}Z" fill="${o.color}" opacity=".12"/>` : '';
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  const xt = []; const span = x1 - x0; const stepMin = span > 5400 ? 30 : span > 2400 ? 10 : 5;
  for (let m = 0; m * 60 <= span; m += stepMin) xt.push(x0 + m * 60);
  CURVES.push({ P, X, Y, x0, x1, W, L, R, fmt: v => o.fmt(v) + (o.unit || '') });
  return `<div class="chart" data-curve="${CURVES.length - 1}" tabindex="0" role="slider" aria-label="${esc(o.label)}, mit Pfeiltasten ablesen" aria-valuemin="0" aria-valuemax="${Math.round(x1 - x0)}" aria-valuenow="0"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
    ${ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--grid)"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end">${esc(o.fmt(t))}</text>`).join('')}
    ${xt.map(x => `<text x="${X(x)}" y="${H - 6}" text-anchor="middle">${Math.round((x - x0) / 60)}′</text>`).join('')}
    ${area}<path d="${d}" fill="none" stroke="${o.color}" stroke-width="1.6" stroke-linejoin="round"/>
    <g class="read" visibility="hidden"><line y1="${T}" y2="${H - B}" stroke="var(--ink-2)" stroke-dasharray="3 3"/><circle r="4" fill="${o.color}" stroke="var(--surface)" stroke-width="2"/></g></svg><div class="tip" hidden></div></div>`;
}
/** Shows the values at one moment in all curves of the workout; at = seconds since the start, null hides them */
function readCurves(at) {
  READ = at;
  const near = (list, k) => list.reduce((m, p) => Math.abs(p[k] - at) < Math.abs(m[k] - at) ? p : m);
  $$('#act-overlay [data-curve]').forEach(el => {
    const c = CURVES[el.dataset.curve], g = el.querySelector('.read'), tip = el.querySelector('.tip');
    tip.hidden = at == null; g.setAttribute('visibility', at == null ? 'hidden' : 'visible');
    if (at == null) return;
    const p = near(c.P, 'x'), x = c.X(p.x), d = near(ACT.data.series, 't').d, w = el.clientWidth;
    g.querySelector('line').setAttribute('x1', x); g.querySelector('line').setAttribute('x2', x);
    g.querySelector('circle').setAttribute('cx', x); g.querySelector('circle').setAttribute('cy', c.Y(p.y));
    tip.innerHTML = `<b>${esc(c.fmt(p.y))}</b> · ${E.fmtTime(p.x)}${d != null ? ` · ${fmtNum(d / 1000, 2)} km` : ''}`;
    tip.style.left = Math.min(Math.max(x / c.W * w, 95), w - 95) + 'px'; tip.style.top = '14px';
    el.setAttribute('aria-valuenow', Math.round(p.x - c.x0)); el.setAttribute('aria-valuetext', tip.textContent);
  });
}
const curveAt = t => t.closest ? t.closest('[data-curve]') : null;
function pointCurve(e) {
  const el = curveAt(e.target);
  if (!el) { if (READ != null) readCurves(null); return; }
  const c = CURVES[el.dataset.curve], r = el.getBoundingClientRect(), f = ((e.clientX - r.left) / r.width * c.W - c.L) / (c.W - c.L - c.R);
  readCurves(c.x0 + Math.min(1, Math.max(0, f)) * (c.x1 - c.x0));
}
document.addEventListener('pointermove', pointCurve);
document.addEventListener('pointerdown', pointCurve);
document.addEventListener('keydown', e => {
  const el = curveAt(e.target), step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!el || !step) return;
  const c = CURVES[el.dataset.curve]; e.preventDefault();
  readCurves(Math.min(c.x1, Math.max(c.x0, (READ ?? c.x0) + step * (c.x1 - c.x0) / 100)));
});
function renderAct() {
  const host = actHost();
  CURVES = []; READ = null;
  if (!ACT) { host.innerHTML = ''; return; }
  const a = ACT.act || {}, D = ACT.data, s = (D && D.summary) || {};
  const run = (s.sport || '').includes('run') || a.sport === 'run';
  const dist = s.total_distance_m ?? a.distance, mov = s.total_timer_time_s ?? a.duration;
  const pace = sp => sp > 0.3 ? E.fmtPace(1000 / sp) : '–';
  const kv = (k, v) => v == null || v === '' || v === '–' ? '' : `<div class="metric"><span class="eyebrow">${k}</span><span class="v num" style="font-size:1.35rem">${v}</span></div>`;
  const vals = [
    kv('Distanz', dist ? fmtNum(dist / 1000, 2) + '<small>km</small>' : null),
    kv('Bewegungszeit', mov ? E.fmtTime(mov) : null),
    kv('Gesamtzeit', s.total_elapsed_time_s && Math.abs(s.total_elapsed_time_s - mov) > 30 ? E.fmtTime(s.total_elapsed_time_s) : null),
    kv(run ? 'Ø Pace' : 'Ø Tempo', dist && mov ? (run ? E.fmtPace(mov / (dist / 1000)) + '<small>/km</small>' : fmtNum(dist / mov * 3.6, 1) + '<small>km/h</small>') : null),
    kv(run ? 'Schnellste Pace' : 'Max. Tempo', s.max_speed_mps ? (run ? pace(s.max_speed_mps) + '<small>/km</small>' : fmtNum(s.max_speed_mps * 3.6, 1) + '<small>km/h</small>') : null),
    kv('Ø HF', (s.avg_heart_rate ?? a.hr) ? Math.round(s.avg_heart_rate ?? a.hr) + '<small>bpm</small>' : null),
    kv('Max. HF', (s.max_heart_rate ?? a.maxHr) ? Math.round(s.max_heart_rate ?? a.maxHr) + '<small>bpm</small>' : null),
    kv('Anstieg', s.total_ascent_m != null ? Math.round(s.total_ascent_m) + '<small>m</small>' : null),
    kv('Abstieg', s.total_descent_m != null ? Math.round(s.total_descent_m) + '<small>m</small>' : null),
    kv('Ø Kadenz', s.avg_cadence ? Math.round(s.avg_cadence) + `<small>${run ? 'spm' : 'rpm'}</small>` : null),
    kv('Max. Kadenz', s.max_cadence ? Math.round(s.max_cadence) + `<small>${run ? 'spm' : 'rpm'}</small>` : null),
    kv('Ø Leistung', s.avg_power_w ? Math.round(s.avg_power_w) + '<small>W</small>' : null),
    kv('Norm. Leistung', s.normalized_power_w ? Math.round(s.normalized_power_w) + '<small>W</small>' : null),
    kv('Max. Leistung', s.max_power_w ? Math.round(s.max_power_w) + '<small>W</small>' : null),
    kv('Trainingseffekt aerob', s.aerobic_training_effect != null ? fmtNum(s.aerobic_training_effect, 1) : null),
    kv('Trainingseffekt anaerob', s.anaerobic_training_effect != null ? fmtNum(s.anaerobic_training_effect, 1) : null),
    kv('TSS', s.training_stress_score ? Math.round(s.training_stress_score) : null),
    kv('Kalorien', s.total_calories ? s.total_calories + '<small>kcal</small>' : null),
    kv('Temperatur', s.avg_temperature_c != null ? Math.round(s.avg_temperature_c) + '<small>°C</small>' : null),
    kv('Runden', s.num_laps || null)
  ].join('');
  let body = '';
  if (ACT.loading) body = '<p class="ink2"><span class="spin"></span> Details werden von Intervals.icu geladen …</p>';
  else if (ACT.err) body = `<p class="small" style="color:var(--bad)">${esc(ACT.err)}</p>`;
  else if (!D) body = '<p class="small muted">Für diese Aktivität gibt es keine Detaildaten (nur mit verbundenem Intervals.icu).</p>';
  if (D) {
    const ser = D.series || [];
    const hr = miniChart(ser.map(p => ({ x: p.t, y: p.hr })), { color: 'var(--bad)', label: 'Pulskurve', unit: ' bpm', fmt: v => Math.round(v), area: true });
    const pc = run ? miniChart(ser.map(p => ({ x: p.t, y: p.speed > 0.8 ? 1000 / p.speed : null })), { color: 'var(--s1)', label: 'Pace', unit: '/km', fmt: v => E.fmtPace(v), invert: true, clip: true })
      : miniChart(ser.map(p => ({ x: p.t, y: p.speed != null ? p.speed * 3.6 : null })), { color: 'var(--s1)', label: 'Tempo', unit: ' km/h', fmt: v => fmtNum(v, 0), clip: true });
    const alt = miniChart(ser.map(p => ({ x: p.t, y: p.alt })), { color: 'var(--ink-2)', label: 'Höhe', fmt: v => Math.round(v) + ' m', area: true, h: 110 });
    const pw = miniChart(ser.map(p => ({ x: p.t, y: p.pw })), { color: 'var(--warn)', label: 'Leistung', fmt: v => Math.round(v) + ' W', clip: true, h: 120 });
    const sec = (t, inner) => inner ? `<div class="stack" style="gap:4px"><span class="eyebrow">${t}</span>${inner}</div>` : '';
    body += sec('Route', trackSvg(D.track, innerWidth < 620 ? 1.3 : 2.4, innerWidth < 620 ? 2 : 4)) + sec('Puls (bpm)', hr) + sec(run ? 'Pace (/km)' : 'Tempo (km/h)', pc) + sec('Höhe', alt) + sec('Leistung', pw);
    const sp = D.splits || [];
    if (sp.length) {
      const fastest = Math.min(...sp.filter(x => !x.partial).map(x => x.duration / (x.distance / 1000)));
      body += sec('Splits pro km', `<div class="tbl-wrap"><table><thead><tr><th>km</th><th class="num">Zeit</th><th class="num">Pace</th><th class="num">Ø HF</th><th class="num">Höhe</th></tr></thead><tbody>
        ${sp.map(x => { const pk = x.duration / (x.distance / 1000); return `<tr><td class="mono">${x.partial ? fmtNum(x.km, 2) : x.km}</td><td class="num mono">${E.fmtTime(x.duration)}</td><td class="num mono" ${pk === fastest ? 'style="color:var(--good);font-weight:600"' : ''}>${E.fmtPace(pk)}</td><td class="num mono">${x.hr || '–'}</td><td class="num mono">${x.elev == null ? '–' : (x.elev > 0 ? '+' : '') + Math.round(x.elev) + ' m'}</td></tr>`; }).join('')}
        </tbody></table></div>`);
    }
    const lp = D.laps || [];
    if (lp.length > 1) {
      const IN = { warmup: 'Einlaufen', cooldown: 'Auslaufen', active: 'Belastung', rest: 'Pause', recovery: 'Erholung', interval: 'Belastung' }, goal = lp.some(l => l.target);
      body += sec(D.lapsLabel || 'Runden (Uhr)', `<div class="tbl-wrap"><table><thead><tr><th>#</th><th>Typ</th>${goal ? '<th class="num">Ziel</th>' : ''}<th class="num">Strecke</th><th class="num">Zeit</th><th class="num">${run ? 'Pace' : 'km/h'}</th><th class="num">Ø HF</th><th class="num">Max HF</th><th class="num">Kadenz</th>${lp.some(l => l.power) ? '<th class="num">Watt</th>' : ''}</tr></thead><tbody>
        ${lp.map(l => `<tr><td class="mono">${l.index + 1}</td><td class="small">${esc(IN[l.intensity] || l.intensity || '')}</td>${goal ? `<td class="num mono">${esc(l.target || '–')}</td>` : ''}<td class="num mono">${l.distance ? (l.distance >= 1000 ? fmtNum(l.distance / 1000, 2) + ' km' : Math.round(l.distance) + ' m') : '–'}</td><td class="num mono">${E.fmtTime(l.duration)}</td><td class="num mono">${l.distance && l.duration ? (run ? E.fmtPace(l.duration / (l.distance / 1000)) : fmtNum(l.distance / l.duration * 3.6, 1)) : '–'}</td><td class="num mono">${l.hr || '–'}</td><td class="num mono">${l.maxHr || '–'}</td><td class="num mono">${l.cadence ? Math.round(l.cadence) : '–'}</td>${lp.some(x => x.power) ? `<td class="num mono">${l.power ? Math.round(l.power) : '–'}</td>` : ''}</tr>`).join('')}
        </tbody></table></div>`);
    }
    if (s.device_product || s.intervals_id) body += `<p class="small muted">${s.device_product ? 'Gerät: ' + esc(s.device_product) : ''}${s.intervals_id ? ` · <a href="https://intervals.icu/activities/${encodeURIComponent(s.intervals_id)}" target="_blank" rel="noopener">in Intervals.icu öffnen</a>` : ''}${s.garmin_activity_id ? ` · <a href="https://connect.garmin.com/modern/activity/${encodeURIComponent(s.garmin_activity_id)}" target="_blank" rel="noopener">in Garmin Connect öffnen</a>` : ''}</p>`;
  }
  const title = s.name || a.name || SPORT_DE[a.sport] || 'Aktivität';
  host.innerHTML = `<div class="sheet-bg" data-act="close-act"><div class="sheet act-sheet" role="dialog" aria-modal="true" aria-label="Aktivität">
    <div class="sheet-top row" style="justify-content:space-between"><span class="eyebrow">${esc(fmtDate(ACT.date || a.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}${s.start_time_local ? ' · ' + esc(String(s.start_time_local).slice(11, 16)) + ' Uhr' : ''}</span><button class="btn ghost" data-act="close-act-btn" aria-label="Schließen">✕</button></div>
    <h2>${esc(title)}</h2>
    <div class="metrics">${vals}</div>
    ${ACT.act ? `<div class="row">${talkButton(a)}</div>` : ''}
    ${body}
  </div></div>`;
}

function wizardHtml() {
  const err = wizardValid();
  const preview = '';
  const opt = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`;
  const pred = S.derived.perf ? E.predictRace(goalFromWizard().distance, S.derived.perf, S.derived.metrics.kmWeekAvg4, S.derived.efforts) : null;
  return `<section class="card stack" style="gap:16px"><div><span class="eyebrow">Neuer Trainingsplan</span><h2>Ziel festlegen</h2></div>
    <div class="fgrid">
      <label class="f">Distanz<select id="w-dist" data-w="dist">${opt('5k', '5 km', W.dist)}${opt('10k', '10 km', W.dist)}${opt('hm', 'Halbmarathon', W.dist)}${opt('m', 'Marathon', W.dist)}${opt('custom', 'Andere …', W.dist)}</select></label>
      ${W.dist === 'custom' ? `<label class="f">Distanz in km<input type="text" inputmode="decimal" id="w-km" data-w="customKm" value="${esc(W.customKm)}"></label>` : ''}
      <label class="f">Wettkampfdatum<input type="date" id="w-date" data-w="date" value="${esc(W.date)}"></label>
      <label class="f">Zielzeit (optional)<input type="text" id="w-target" data-w="target" placeholder="${pred ? 'Prognose ' + E.fmtTime(pred) : 'z. B. 45:00'}" value="${esc(W.target)}"></label>
      <label class="f">Planstart<input type="date" id="w-start" data-w="start" value="${esc(W.start)}"></label>
      <label class="f">Name (optional)<input type="text" id="w-name" data-w="name" placeholder="z. B. Nikolauslauf" value="${esc(W.name)}"></label>
    </div>
    ${W.target.trim() ? '' : '<p class="small muted">Ohne Zielzeit schlägt die KI eine vor.</p>'}
    <div class="fgrid">
      <label class="f">Lauftage pro Woche (optional)<select id="p-days" data-p="daysPerWeek">${opt('', 'Automatisch', S.profile.daysPerWeek || '')}${[3, 4, 5, 6, 7].map(n => opt(n, n + ' Tage', S.profile.daysPerWeek)).join('')}</select></label>
      <label class="f">Krafttraining pro Woche<select id="p-kraft" data-p="strengthPerWeek">${opt('', 'Keines', S.profile.strengthPerWeek || '')}${[1, 2, 3].map(n => opt(n, n + '-mal', S.profile.strengthPerWeek)).join('')}</select></label>
      <label class="f">Langer Lauf am<select id="p-long" data-p="longRunDay">${DOW_LONG.map((d, i) => opt(i, d, S.profile.longRunDay)).join('')}</select></label>
    </div>
    <div class="stack" style="gap:6px"><div class="row" style="justify-content:space-between"><span class="f" style="font-size:.85rem;color:var(--ink-2);font-weight:500">Zeit pro Wochentag (optional)</span>${Array.isArray(S.profile.availability) ? '<button class="btn ghost small" data-act="avail-reset">Zurücksetzen</button>' : ''}</div>
      <div class="avail">${DOW_LONG.map((d, i) => { const cur = Array.isArray(S.profile.availability) ? S.profile.availability[i] : null; return `<div class="av-row"><span>${d}</span><div class="seg">${['none', 'little', 'much'].map(v => `<button type="button" data-act="avail" data-dow="${i}" data-v="${v}" aria-pressed="${cur === v}">${AV_LABEL[v]}</button>`).join('')}</div></div>`; }).join('')}</div>
      <span class="small muted">Keine = kein Lauf · Wenig = eher kürzere Einheiten · Viel = die langen Einheiten. Relativ gemeint, keine feste Grenze. Nicht gesetzt = flexibel.</span></div>
    <label class="f">Wünsche (optional)<textarea id="w-wish" data-w="wish" placeholder="z. B. Intervalle lieber auf der Bahn, 20.–27.11. Urlaub ohne Laufen, mittwochs Lauftreff">${esc(W.wish)}</textarea></label>
    ${CAP.sample ? '' : '<p class="small muted">Keine KI verbunden – Pläne werden von der KI erstellt. <button class="btn ghost small" data-act="goto" data-tab="daten">KI verbinden</button></p>'}
    ${singleDays().some(d => d.date >= TODAY) ? '<p class="small muted">Deine einzeln geplanten Einheiten ab dem Planstart gehen im neuen Plan auf.</p>' : ''}
    ${err ? `<p class="note warn">${esc(err)}</p>` : preview}
    ${W.suggest ? `<div class="note ${W.suggest.hard ? 'warn' : 'info'} stack" style="gap:6px" role="status"><span>${esc(W.suggest.text)}</span>
      <div class="row">${W.suggest.hard ? '<button class="btn primary" data-act="hard-yes">Ja, anspruchsvoll planen</button>' : `<button class="btn primary" data-act="suggest-yes">Ja, ${esc(E.fmtTime(W.suggest.time))} angehen</button>`}<button class="btn ghost" data-act="suggest-no">Andere Zielzeit</button></div></div>` : ''}
    <div class="row">
      <button class="btn primary" data-act="make-plan-ai" ${err || !CAP.sample || S.aiBusy || W.suggest ? 'disabled' : ''}>${S.aiBusy ? '<span class="spin"></span> KI plant …' : 'Plan erstellen'}</button>
      ${S.aiBusy ? '<button class="btn ghost" data-act="ai-stop">Stopp</button>' : ''}
      <span class="small muted" id="ai-progress"></span>
    </div>
  </section>`;
}

function engineCtx(goal) {
  return { goal, profile: S.profile, analysis: S.derived.analysis, zones: S.derived.zones, perf: S.derived.perf, efforts: S.derived.efforts, vdot: S.derived.vdot };
}
// --- AI plan
function athleteSummary() {
  const D = S.derived, a = D.analysis, z = D.zones, m = D.metrics;
  const zoneTxt = z ? z.zones.map(q => `${q.id} ${q.name}: ${q.paceSlow ? E.fmtPace(q.paceFast) + '–' + E.fmtPace(q.paceSlow) : '>' + E.fmtPace(q.paceFast)}/km${q.hrLow ? `, HF ${q.hrLow}–${q.hrHigh}` : ''}`).join('\n') : 'keine Zonen (keine Leistungsdaten)';
  return [
    `Profil: ${S.profile.age ? 'Alter ' + S.profile.age + ', ' : ''}${S.profile.weightKg ? 'Gewicht ' + S.profile.weightKg + ' kg, ' : ''}Max-HF ${S.profile.maxHR || '?'}, Ruhe-HF ${S.profile.restHR || '?'}, Lauftage/Woche ${S.profile.daysPerWeek || 'automatisch'}, Long-Run-Tag ${DOW_LONG[S.profile.longRunDay]}`,
    `Fitness: CTL ${fmtNum(m.ctl)}, ATL ${fmtNum(m.atl)}, TSB ${fmtNum(m.tsb)}, ACWR ${m.acwr == null ? '–' : fmtNum(m.acwr, 2)}, km letzte 7 Tage ${fmtNum(m.km7)}, Ø 4 Wochen ${fmtNum(m.kmWeekAvg4)}, Ø 12 Wochen ${fmtNum(m.kmWeekAvg12)}`,
    D.perf ? `Leistung: Schwellenpace ${E.fmtPace(z.anchors.lt2Pace)}/km, ${D.vo2Source === 'garmin' ? 'VO₂max' : 'VDOT'} ${fmtNum(D.vdot, 1)}. Prognosen: ${D.predictions.map(p => E.distLabel(p.distance) + ' ' + E.fmtTime(p.time)).join(', ')}` : 'Leistung: unbekannt',
    `Zonen:\n${zoneTxt}`,
    `Wochen-km (älteste zuerst): ${D.weekly.slice(-10).map(w => fmtNum(w.km)).join(', ')}`,
    `Historie: ${a.lastRace ? `letzter Wettkampf ${E.distLabel(a.lastRace.distance)} am ${a.lastRace.date}${a.lastRace.time ? ' in ' + E.fmtTime(a.lastRace.time) : ''}, vor ${a.daysSinceRace} Tagen, Rest-Regeneration ${a.recoveryRemaining} Tage` : 'kein Wettkampf erkannt'}. ${a.detrained ? 'Trainingspause/Detraining erkannt.' : ''} ${a.recentBlock ? 'Frischer Trainingsblock vorhanden.' : ''}`,
    `Hinweise der Engine: ${a.notes.map(n => n.text).join(' ')}`
  ].join('\n');
}

function compactPlan(plan, onlyFrom) {
  return plan.weeks.filter(w => !onlyFrom || E.isoDate(E.addDays(w.start, 6)) >= onlyFrom).map(w => `W${w.index} ${w.start} ${w.phaseLabel}${w.down ? ' (Entlastung)' : ''} Ziel ${fmtNum(w.targetKm)} km:\n` + w.days.map(d => `  ${E.DOW_DE[d.dow]}(${d.dow}) ${d.date} [${d.type}] ${d.title} | ${d.dsl}`).join('\n')).join('\n');
}

let aiCtl = null;
const predictedFor = goal => S.derived.perf ? E.predictRace(goal.distance, S.derived.perf, S.derived.metrics.kmWeekAvg4, S.derived.efforts) : null;
/** Mondays from the start of the plan to the race */
function planWeeks(goal) {
  const mon = E.mondayOf(goal.startDate), n = Math.max(1, Math.round(E.daysBetween(mon, E.mondayOf(goal.raceDate)) / 7) + 1);
  return Array.from({ length: n }, (_, i) => E.isoDate(E.addDays(mon, i * 7)));
}
/** HMT and MT in a workout written out for the goal of the plan */
const withPaces = dsl => S.plan ? E.expandPaces(dsl, S.plan.goal.distance, rpPace()) : String(dsl);
const kmWith = rp => dsl => E.estimateWorkout(dsl, zonesNow(), rp).distanceM / 1000;
/** No target time: the AI suggests a realistic one from weeks to race and current form; the user confirms */
async function suggestTarget(goal, signal) {
  const pred = predictedFor(goal);
  const r = await CAP.sample.json(`Der Athlet plant ${E.distLabel(goal.distance)} am ${goal.raceDate}, also in ${planWeeks(goal).length} Wochen, und hat keine Zielzeit genannt.${pred ? ` Prognose aus aktueller Form: ${E.fmtTime(pred)}.` : ''}

${athleteSummary()}

Schlag eine realistische, motivierende Zielzeit für diesen Zeitraum vor. Begründe in einem Satz mit den Wochen bis zum Rennen und der aktuellen Form in Worten, die der Athlet versteht (z. B. Schwellentempo, aktuelle Prognose), und frag am Ende, ob er das angehen möchte. Beispiel: „Bei 12 Wochen bis zum Rennen und deinem Schwellentempo von 3:54/km wären 36:30 realistisch. Möchtest du das angehen?“ Du-Form, keine Fachkürzel.
Antwort nur als JSON: {"targetTime":"h:mm:ss oder mm:ss","text":"…"}`, { mode: 'general', modelTier: 'quick', signal });
  const time = E.parseRaceTime(String(r && r.targetTime || ''), goal.distance);
  if (!(time > 0)) throw { code: 'invalid_json', message: 'no target' };
  return { time, text: String(r.text || '').slice(0, 400) };
}
/** Very ambitious target time or a start well above the current volume: the reasons in numbers, otherwise ''. Said once; when confirmed, the plan goes for it (bold) */
function hardGoal(goal) {
  const n = planWeeks(goal).length, pred = predictedFor(goal), base = E.trainingBase(S.activities, TODAY), c = E.goalCheck(goal, pred, base && base.weekKm, n);
  return !c.hard ? '' : [c.fast ? `${E.fmtTime(goal.targetTime)} sind sehr ehrgeizig.` : '',
    c.fast ? `Deine Prognose liegt gerade bei ${E.fmtTime(pred)}. Das Ziel ist ${fmtNum(c.gap * 100)} % schneller, in ${n} Wochen.` : '',
    !c.jump ? '' : base ? `Der Plan geht gleich zu Beginn auf etwa ${c.startKm} km pro Woche, zuletzt waren es bei dir etwa ${fmtNum(base.weekKm)} km.` : `Der Plan geht gleich zu Beginn auf etwa ${c.startKm} km pro Woche, von dir sind noch keine Läufe bekannt.`,
    'Damit steigt das Verletzungsrisiko. Wenn du es trotzdem willst, wird der Plan so angesetzt; danach kannst du ihn mit dem Coach anpassen.'].filter(Boolean).join(' ');
}
/** AI days of one week -> plan days (invalid notation is dropped and listed in bad) */
function toDays(aw, start, goal, bad) {
  const days = [];
  (aw.days || []).forEach(d => {
    const dow = Number(d.dow);
    const date = E.isoDate(E.addDays(start, dow));
    if (!(dow >= 0 && dow <= 6) || date < goal.startDate || days.some(x => x.dow === dow)) return;
    const dsl = E.expandPaces(d.dsl, goal.distance, goal.targetTime / (goal.distance / 1000)), error = E.validateDsl(dsl); if (error) { bad.push({ date, dsl: d.dsl, error }); return; }
    days.push({ date, dow, type: TYPES.includes(d.type) ? d.type : 'easy', title: String(d.title || 'Lauf').slice(0, 60), dsl, notes: String(d.notes || '').slice(0, 300) });
  });
  return days.sort((a, b) => a.dow - b.dow);
}
/** Strength sessions of one AI week; only on days for which free(date) is true, the ones there before are replaced */
function takeKraft(aw, start, free) {
  if (!Array.isArray(aw.strength)) return;
  S.kraft = S.kraft.filter(k => k.date < start || k.date > E.isoDate(E.addDays(start, 6)) || !free(k.date));
  aw.strength.forEach(k => { const date = E.isoDate(E.addDays(start, Number(k.dow))); if (Number(k.dow) >= 0 && Number(k.dow) <= 6 && free(date)) try { setKraft(date, { title: k.title, min: k.min, notes: String(k.exercises || '').replace(/;\s*/g, '\n') }); } catch (e) { /* unusable duration: left out */ } });
}
const PH = { recovery: 'Regeneration', base: 'Grundlage', build: 'Aufbau', specific: 'Wettkampfspezifisch', taper: 'Tapering' };
const PLAN_JSON = `{"summary":"3–5 Sätze: Plan-Logik, Umfangsverlauf, wie Wünsche und Zeitfenster umgesetzt sind","rpPace":"m:ss","weeks":[{"index":1,"phase":"recovery|base|build|specific|taper","phaseLabel":"kurzer Name","targetKm":0,"down":false,"days":[{"dow":0,"type":"easy|long|quality|recovery|race","title":"…","dsl":"…","notes":"1 Satz Zweck/Ausführung, bei langen Läufen dazu Verpflegung"}],"strength":[{"dow":1,"title":"…","min":40,"exercises":"Übung 3×8; Übung …"}]}]}
dow: 0=Mo … 6=So. Nur Lauftage in "days". "strength" nur, wenn Krafttraining gewünscht ist, sonst weglassen.`;
/** Goal, form and habits of the athlete for the planning AI. o = { wish, days, longDay, strength, bold } */
function planFacts(goal, o, minKm) {
  const pace = E.racePaces(goal.distance, goal.targetTime / (goal.distance / 1000)), pred = predictedFor(goal), from = d => E.isoDate(E.addDays(TODAY, -d));
  const recent = S.activities.filter(a => a.date >= from(28)).map(a => `${a.date} ${SPORT_DE[a.sport] || a.sport} ${a.name || ''} · ${fmtNum(a.distance / 1000, 1)} km · ${E.fmtTime(a.duration)}${a.sport === 'run' && a.distance ? ' · ' + E.fmtPace(a.duration / (a.distance / 1000)) + '/km' : ''}${a.hr ? ' · HF ' + Math.round(a.hr) : ''}`).join('\n');
  const l30 = Math.max(0, ...S.activities.filter(a => a.sport === 'run' && a.date >= from(30)).map(a => a.distance / 1000));
  const av = Array.isArray(S.profile.availability) ? S.profile.availability.map((v, i) => `${DOW_LONG[i]}: ${AV_LABEL[v] || 'flexibel'}`).join(', ') + ' (relativ: längere Einheiten auf Tage mit viel Zeit, kürzere auf Tage mit wenig Zeit; „wenig“ ist keine feste Grenze; „keine“ = kein Lauf)' : 'nicht angegeben';
  return `ZIEL: ${goal.name}, ${E.distLabel(goal.distance)} am ${goal.raceDate} (${DOW_LONG[E.dowMon(goal.raceDate)]}).
ZIELZEIT: ${E.fmtTime(goal.targetTime)} (${E.fmtPace(goal.targetTime / (goal.distance / 1000))}/km).
HALBMARATHONTEMPO (HMT): ${E.fmtPace(pace.HMT)}/km. MARATHONTEMPO (MT): ${E.fmtPace(pace.MT)}/km, passend zur Zielzeit.
SPITZENUMFANG FÜR DIESE ZIELZEIT: ${Math.max(...E.volumeRow(goal.distance, goal.targetTime))} km in der stärksten Woche.
${pred ? `PROGNOSE aus aktueller Form: ${E.fmtTime(pred)} (${E.fmtPace(pred / (goal.distance / 1000))}/km).\n` : ''}${o.bold ? 'EHRGEIZIGES ZIEL, BESTÄTIGT: Der Athlet kennt Risiko und Abstand zur Prognose und will es trotzdem. Plane voll auf die Zielzeit.\n' : ''}PLANSTART: ${goal.startDate}. Tage vor dem Planstart weglassen.
KÜRZESTER LAUF: ${fmtNum(minKm, 1)} km mit Ein- und Auslaufen. Lieber einen Lauf weniger als mehrere kurze; kürzer nur, wenn ein Wunsch es verlangt.
LAUFTAGE PRO WOCHE: ${o.days || 'nicht festgelegt – du entscheidest nach dem Wochenumfang'}.
BEVORZUGTER TAG FÜR DEN LANGEN LAUF: ${DOW_LONG[o.longDay != null ? o.longDay : 6]}.
KRAFTTRAINING PRO WOCHE: ${o.strength ? o.strength + '-mal' : 'keines, außer ein Wunsch verlangt es'}.
ZEIT PRO WOCHENTAG: ${av}
WÜNSCHE DES ATHLETEN (verbindlich, haben Vorrang; in "summary" bestätigen, wie du sie umgesetzt hast): ${o.wish || 'keine'}

ATHLET:
${athleteSummary()}

L30 (längster Lauf der letzten 30 Tage): ${l30 ? fmtNum(l30, 1) + ' km' : 'kein Lauf'}.

WOCHENUMFÄNGE LETZTE 16 WOCHEN:
${S.derived.weekly.map(w => `${w.week}: ${fmtNum(w.km, 1)} km, ${w.runs} Läufe, längster ${fmtNum(w.longest, 1)} km`).join('\n')}

AKTIVITÄTEN LETZTE 28 TAGE:
${recent || 'keine'}`;
}
/** Phases, km per week and peak after the weeks have changed */
function finishPlan(plan) {
  const phases = [];
  plan.weeks.forEach(w => { const last = phases[phases.length - 1]; if (last && last.id === w.phase && last.name === w.phaseLabel) last.weeks++; else phases.push({ id: w.phase, name: w.phaseLabel, weeks: 1 }); });
  plan.skeleton.phases = phases;
  E.annotatePlan(plan, zonesNow());
  const kms = plan.weeks.map(w => w.estKm || 0);
  plan.volume = { startKm: kms.find(k => k > 0) || 0, peakKm: Math.max(...kms) };
}
const writing = say => ({ text }) => { const n = (text.match(/"index"|"date"/g) || []).length; say(n ? `schreibt Woche ${n} …` : 'denkt nach …'); };
/** The AI writes the whole plan from the built-in training knowledge (prompts/planner.md) and the athlete's data; no web search.
 *  Used by the form and by the coach. o = facts for planFacts + { signal, say }; returns the sessions with invalid notation */
async function createPlan(goal, o) {
  const cal = planWeeks(goal), total = cal.length, rpGoal = goal.targetTime / (goal.distance / 1000), base = E.trainingBase(S.activities, TODAY), kmOf = kmWith(rpGoal);
  const frame = E.volumeFrame(goal, total, base && base.weekKm), minKm = E.shortestRun(frame[0].km);
  if (total > 1) frame[0].km = Math.round(frame[0].km * (7 - E.dowMon(goal.startDate)) / 7); // start in the middle of a week
  const alone = singleDays().filter(d => d.date >= goal.startDate && d.date <= goal.raceDate);
  o.say('KI schreibt deinen Plan … das dauert ein paar Minuten');
  const res = await CAP.sample.json(`Erstelle einen vollständigen, individuellen Lauf-Trainingsplan, der die ZIELZEIT erreichbar macht.

${planFacts(goal, o, minKm)}
${alone.length ? `\nSCHON GEPLANT (einzelne Einheiten, möglichst an diesen Tagen übernehmen): ${alone.map(d => `${d.date} ${d.title}: ${d.dsl}`).join(' | ')}\n` : ''}
KALENDER (fest, ${total} Wochen, Woche beginnt montags) mit UMFANGSRAHMEN (Zielumfang je Woche):
${cal.map((d, i) => `W${i + 1}: ${d} · Ziel ${frame[i].km} km${frame[i].race ? ' und das Rennen (Rennwoche)' : frame[i].relief ? ' (Entlastung)' : frame[i].taper ? ' (Taper)' : ''}`).join('\n')}

ANTWORT: ausschließlich JSON, ohne Text davor oder danach:
${PLAN_JSON}
Der Wettkampf am ${goal.raceDate} ist eine Einheit mit type "race". Alle ${total} Wochen ausgeben.`, { mode: 'plan', modelTier: 'default', signal: o.signal, onText: writing(o.say) });
  const bad = [], ai = i => (res.weeks || []).find(x => Number(x.index) === i + 1) || {};
  const weeks = cal.map((start, i) => {
    const aw = ai(i), days = toDays(aw, start, goal, bad), phase = PH[aw.phase] ? aw.phase : 'build';
    // slightly too short sessions are slips of the AI; much shorter ones were asked for as a wish
    days.forEach(d => { if (d.type !== 'race' && kmOf(d.dsl) > minKm - 2) d.dsl = E.fillShort(d.dsl, minKm, d.type === 'easy' || d.type === 'recovery', kmOf); });
    return { index: i + 1, start, phase, phaseLabel: String(aw.phaseLabel || PH[phase]).slice(0, 30), targetKm: Number(aw.targetKm) || null, down: !!aw.down, days };
  });
  if (!weeks.some(w => w.days.length)) throw { code: 'invalid_json', message: 'leer' };
  if (o.days !== 7) E.ensureRestDay(weeks, S.profile.availability, kmOf);
  // the AI often writes less than it announces: up to its own target, so that weeks it made shorter on purpose (holiday) stay
  weeks.forEach((w, i) => { if (w.targetKm && !frame[i].race && w.days.reduce((s, d) => s + kmOf(d.dsl), 0) < 0.95 * w.targetKm) E.fitWeek(w.days, Math.min(w.targetKm, frame[i].km * 1.1), kmOf, minKm); });
  const rpIn = E.parseTime(String(res.rpPace || '')), summary = String(res.summary || '');
  const plan = {
    id: 'p' + Date.now().toString(36), createdAt: new Date().toISOString(), source: 'ai',
    goal: Object.assign({}, goal), minKm, rpPace: rpIn > 120 && rpIn < 900 ? rpIn : rpGoal, predicted: predictedFor(goal),
    mode: null, modeLabel: 'Zielzeit', wishes: { days: o.days || null, longDay: o.longDay ?? null, strength: o.strength || null, bold: !!o.bold, wish: o.wish || '' },
    aiSummary: summary.slice(0, 2500),
    skeleton: { phases: [], reasons: [summary], startMon: cal[0], total }, weeks
  };
  finishPlan(plan);
  S.plan = plan; S.vorlage = null; W.adjust = false;
  S.kraft = S.kraft.filter(k => k.date < goal.startDate || k.date > goal.raceDate);
  weeks.forEach((w, i) => takeKraft(ai(i), w.start, d => d >= goal.startDate && d < goal.raceDate));
  // single sessions within the weeks of the plan are part of it now: those before its start and after the race stay, the others were given to the AI
  S.single.weeks.forEach(w => {
    const pw = weeks.find(x => x.start === w.start); if (!pw) return;
    pw.days = pw.days.concat(w.days.filter(d => d.date < goal.startDate || d.date > goal.raceDate)).sort((a, b) => a.dow - b.dow); w.days = [];
  });
  annotate();
  save(['plan', 'vorlage']);
  return bad;
}
/** The form in the plan tab */
async function makePlanAI() {
  if (!CAP.sample || S.aiBusy) return;
  const goal = goalFromWizard(), hard = goal.targetTime && W.sure !== 'ok' ? hardGoal(goal) : '';
  if (hard && !W.sure) { W.suggest = { hard: true, text: hard }; render(); return; }
  S.aiBusy = true; render();
  aiCtl = new AbortController();
  const say = t => { const el = $('#ai-progress'); if (el) el.textContent = t; };
  try {
    if (!goal.targetTime) W.suggest = await suggestTarget(goal, aiCtl.signal);
    else {
      const p = S.profile, bad = await createPlan(goal, { wish: W.wish.trim(), days: p.daysPerWeek, longDay: p.longRunDay, strength: p.strengthPerWeek, bold: !!hard, signal: aiCtl.signal, say });
      W.confirmNew = false; W.sure = null;
      toast(bad.length ? `Plan erstellt · ${bad.length} Einheit(en) mit ungültiger Notation verworfen` : 'Plan erstellt');
    }
  } catch (e) {
    if (e && e.code !== 'cancelled') toast(sampleErrText(e));
  } finally { S.aiBusy = false; render(); }
}

// --- the coach changes weeks or the whole plan
/** Weeks of the plan touched by from..to, and which days may change: from today on, not already run */
function planRange(from, to) {
  if (!S.plan) throw new Error('Es gibt keinen Trainingsplan. create_plan legt einen an, set_workout einzelne Einheiten.');
  [from, to].forEach(d => { if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('from und to als YYYY-MM-DD angeben'); });
  const a = from && from > TODAY ? from : TODAY, b = to && to < S.plan.goal.raceDate ? to : S.plan.goal.raceDate;
  const weeks = S.plan.weeks.filter(w => E.isoDate(E.addDays(w.start, 6)) >= a && w.start <= b);
  if (!weeks.length) throw new Error('In diesem Zeitraum liegt keine kommende Woche des Plans');
  return { weeks, free: d => d >= a && d <= b && !doneFor(d).length };
}
const planMinKm = () => S.plan.minKm || (E.trainingBase(S.activities, TODAY) || { minKm: 5 }).minKm;
/** More or less volume without the AI: easy and long runs change, sessions with pace stay */
function changeVolume({ percent, from, to }) {
  const p = Number(percent); if (!p || Math.abs(p) > 100) throw new Error('percent zwischen -100 und 100 angeben, zum Beispiel 10');
  const { weeks, free } = planRange(from, to), kmOf = kmWith(rpPace()), minKm = planMinKm();
  const out = weeks.filter(w => E.isoDate(E.addDays(w.start, 6)) < S.plan.goal.raceDate).map(w => { // the race week stays, even if the AI forgot the race; smaller races before do not matter
    const open = w.days.filter(d => free(d.date)), before = w.estKm, was = open.reduce((s, d) => s + kmOf(d.dsl), 0), want = was * (1 + p / 100);
    if (!was) return null;
    const got = E.fitWeek(open, want, kmOf, minKm);
    return { w, before, reached: Math.abs(got - want) <= Math.max(1, want * 0.03) };
  }).filter(Boolean);
  finishPlan(S.plan); out.forEach(x => { x.w.targetKm = Math.round(x.w.estKm); });
  return { ok: out.length > 0, weeks: out.map(x => ({ week: x.w.index, start: x.w.start, km_before: x.before, km_now: x.w.estKm, ...(x.reached ? {} : { reached: false }) })) };
}
/** The planning AI rewrites the weeks from..to after a wish. Nothing changes unless its answer is complete */
async function changePlan({ wish, from, to, target_time }, signal, say) {
  if (!String(wish || '').trim()) throw new Error('wish fehlt');
  const { weeks, free } = planRange(from, to), P = S.plan, all = weeks[weeks.length - 1] === P.weeks[P.weeks.length - 1] && !P.weeks.some(w => w.start > TODAY && w.start < weeks[0].start);
  const time = target_time ? E.parseRaceTime(String(target_time), P.goal.distance) : null; if (target_time && !(time > 0)) throw new Error('target_time als h:mm:ss oder mm:ss angeben');
  const old = P.goal.targetTime || P.rpPace * P.goal.distance / 1000, goal = Object.assign({}, P.goal, { targetTime: time || old }), o = P.wishes || { days: S.profile.daysPerWeek, longDay: S.profile.longRunDay };
  const kraft = S.kraft.filter(k => k.date >= weeks[0].start && k.date <= goal.raceDate).map(k => `${k.date} ${k.title} (${k.min} min): ${k.notes}`).join('\n');
  say('KI baut deinen Plan um … das kann ein paar Minuten dauern');
  let res;
  try {
    res = await CAP.sample.json(`Ändere den bestehenden Trainingsplan des Athleten.

ÄNDERUNGSWUNSCH (verbindlich): ${String(wish).trim()}
Setz ihn in jeder betroffenen Woche vollständig um, auch wenn er von Prinzipien, Richtwerten oder früheren Wünschen abweicht. Bedenken gehören nur in "summary". Was der Wunsch nicht berührt, übernimmst du unverändert.${time ? ' Die Zielzeit ist neu: Schreib feste Paces für Halbmarathon- und Marathontempo wieder als HMT und MT.' : ''}

${planFacts(goal, o, planMinKm())}

BISHERIGER PLAN, zu ändernde Wochen ${weeks[0].index} bis ${weeks[weeks.length - 1].index} (heute ist ${TODAY}; Tage davor und schon gelaufene bleiben, wie sie sind):
${compactPlan({ weeks })}
${kraft ? `\nGEPLANTES KRAFTTRAINING:\n${kraft}\n` : ''}
ANTWORT: ausschließlich JSON, ohne Text davor oder danach:
${PLAN_JSON}
"index" ist die Wochennummer des bisherigen Plans. Gib die Wochen ${weeks.map(w => w.index).join(', ')} vollständig aus, mit allen Lauftagen, auch den unveränderten. "strength" gibst du nur an, wenn sich das Krafttraining ändert, dann mit allen Einheiten der Woche.`, { mode: 'plan', modelTier: 'default', signal, onText: writing(say) });
  } catch (e) { throw new Error('Der Plan ist unverändert. ' + (e && e.code ? sampleErrText(e) : e.message)); }
  const bad = [], next = weeks.map(w => {
    const aw = (res.weeks || []).find(x => Number(x.index) === w.index);
    if (!aw || !Array.isArray(aw.days)) throw new Error(`Der Plan ist unverändert: In der Antwort fehlt Woche ${w.index}.`);
    const days = toDays(aw, w.start, { ...goal, startDate: TODAY }, bad).filter(d => free(d.date) && d.date !== goal.raceDate);
    return { w, aw, days: days.concat(w.days.filter(d => !free(d.date) || d.date === goal.raceDate)).sort((a, b) => a.dow - b.dow) };
  });
  if (!next.some(x => x.days.length)) throw new Error('Der Plan ist unverändert: Die Antwort enthielt keine Einheiten.');
  const out = next.map(({ w, aw, days }) => {
    const before = w.estKm;
    Object.assign(w, { days, targetKm: Number(aw.targetKm) || w.targetKm, down: aw.down == null ? w.down : !!aw.down, phase: PH[aw.phase] ? aw.phase : w.phase, phaseLabel: String(aw.phaseLabel || w.phaseLabel).slice(0, 30) });
    takeKraft(aw, w.start, d => free(d) && d !== goal.raceDate);
    return { w, before };
  });
  if (time) { P.goal = goal; P.rpPace = time / (goal.distance / 1000); }
  if (all && res.summary) P.aiSummary = String(res.summary).slice(0, 2500);
  finishPlan(P);
  return { ok: true, summary: String(res.summary || ''), weeks: out.map(({ w, before }) => ({ week: w.index, start: w.start, km_before: before, km_now: w.estKm, runs: w.days.length, strength: S.kraft.filter(k => k.date >= w.start && k.date <= E.isoDate(E.addDays(w.start, 6))).length })), ...(bad.length ? { left_out_invalid: bad } : {}) };
}
/** A whole plan from the chat, by the same rules as the form */
async function planFromChat(i, signal, say) {
  const distance = Number(i.distance_km) * 1000, day = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d)), startDate = day(i.start_date) && i.start_date > TODAY ? i.start_date : TODAY;
  if (!(distance >= 1000 && distance <= 200000)) throw new Error('distance_km fehlt');
  if (!day(i.race_date) || i.race_date <= startDate) throw new Error('race_date (YYYY-MM-DD) muss nach dem Planstart liegen');
  if (E.daysBetween(startDate, i.race_date) > 7 * 30) throw new Error('Ein Plan hat höchstens 30 Wochen, wähle ein späteres start_date');
  const targetTime = i.target_time ? E.parseRaceTime(String(i.target_time), distance) : null; if (i.target_time && !(targetTime > 0)) throw new Error('target_time als h:mm:ss oder mm:ss angeben');
  const goal = { distance, raceDate: i.race_date, startDate, targetTime, mode: null, name: String(i.name || E.distLabel(distance)).slice(0, 60) }, num = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : null;
  if (!targetTime) { const s = await suggestTarget(goal, signal); return { created: false, ask_athlete: s.text, suggested_target_time: E.fmtTime(s.time) }; }
  const hard = hardGoal(goal); if (hard && !i.confirmed) return { created: false, ask_athlete: hard };
  const p = S.profile, bad = await createPlan(goal, { wish: String(i.wishes || ''), days: num(i.days_per_week, 1, 7) || p.daysPerWeek, longDay: num(i.long_run_day, 0, 6) ?? p.longRunDay, strength: num(i.strength_per_week, 0, 7) ?? p.strengthPerWeek, bold: !!hard, signal, say });
  return { created: true, summary: S.plan.aiSummary, weeks: S.plan.weeks.map(w => ({ week: w.index, start: w.start, phase: w.phaseLabel, km: w.estKm, runs: w.days.length })), ...(bad.length ? { left_out_invalid: bad } : {}) };
}

function sampleErrText(e) {
  const c = e && e.code;
  return c === 'not_granted' || c === 'sampling_disabled' ? 'KI ist für diese Seite nicht freigegeben.' : c === 'rate_limited' ? 'KI-Limit erreicht. Bitte später erneut versuchen.' : c === 'invalid_json' ? 'Die KI-Antwort war kein gültiger Plan. Bitte erneut versuchen.' : c === 'session_expired' ? 'Bitte bei Claude neu anmelden.' : 'KI gerade nicht erreichbar. Bitte erneut versuchen.';
}

const TYPES = ['easy', 'long', 'quality', 'recovery', 'race'];
// ------------------------------------------------------------ day sheet
let SHEET = null;
function openDay(date) {
  const hit = plannedOn(date);
  if (!hit) return;
  SHEET = { date, title: hit.day.title, dsl: hit.day.dsl, notes: hit.day.notes || '', type: hit.day.type, moveTo: '', confirmDel: false };
  renderSheet();
}
function renderSheet() {
  const ov = $('#overlay');
  if (!SHEET) { ov.innerHTML = ''; return; }
  const hit = plannedOn(SHEET.date);
  if (!hit) { SHEET = null; ov.innerHTML = ''; return; }
  const d = hit.day, dsl = withPaces(SHEET.dsl), err = E.validateDsl(dsl);
  const est = err ? null : E.estimateWorkout(dsl, zonesNow(), rpPace());
  const done = doneFor(SHEET.date);
  ov.innerHTML = `<div class="sheet-bg" data-act="close-sheet"><div class="sheet" role="dialog" aria-modal="true" aria-label="Einheit">
    <div class="sheet-top row" style="justify-content:space-between"><span class="eyebrow">${esc(fmtDate(SHEET.date, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${esc(weekName(hit.week))}</span><button class="btn ghost" data-act="close-sheet-btn" aria-label="Schließen">✕</button></div>
    <h2>${esc(d.title)}</h2>
    <div class="row small"><span class="mono">≈ ${est ? fmtNum(est.distanceM / 1000, 1) : '–'} km</span><span class="mono">≈ ${est ? Math.round(est.durationSec / 60) : '–'} min</span><span class="mono">Belastung ${est ? Math.round(est.load) : '–'}</span></div>
    ${err ? `<p class="note warn">${esc(err)}</p>` : stepsHtml(dsl, rpPace())}
    ${d.notes ? `<p class="ink2">${esc(d.notes)}</p>` : ''}
    ${done.length ? `<p class="note info">Gelaufen: ${done.map(a => `${esc(a.name || 'Lauf')} ${fmtNum(a.distance / 1000, 1)} km in ${E.fmtTime(a.duration)} (${E.fmtPace(a.duration / (a.distance / 1000))}/km)`).join(', ')}</p>` : ''}
    <div class="row"><button class="btn primary" data-act="export-day" ${CAP.downloads && !err ? '' : 'disabled'}>Export (FIT)</button>${SHEET.date >= TODAY ? `<button class="btn" data-act="day-coach" ${CAP.sample && !S.coachBusy ? '' : 'disabled'}>Mit Coach ändern</button>` : ''}</div>
    <details id="s-edit" ${SHEET.editOpen ? 'open' : ''}><summary>Einheit bearbeiten</summary><div class="stack" style="margin-top:10px">
      <label class="f">Titel<input type="text" id="s-title" data-s="title" value="${esc(SHEET.title)}"></label>
      <label class="f">Typ<select id="s-type" data-s="type">${TYPES.map(t => `<option value="${t}" ${SHEET.type === t ? 'selected' : ''}>${{ easy: 'Locker', long: 'Langer Lauf', quality: 'Qualität', recovery: 'Regeneration', race: 'Wettkampf' }[t]}</option>`).join('')}</select></label>
      <label class="f">Workout (Notation)<textarea id="s-dsl" data-s="dsl" class="mono" spellcheck="false">${esc(SHEET.dsl)}</textarea></label>
      <label class="f">Notiz<textarea id="s-notes" data-s="notes">${esc(SHEET.notes)}</textarea></label>
      <div class="row"><button class="btn dark" data-act="save-day" ${err ? 'disabled' : ''}>Speichern</button></div>
      <div class="row"><label class="f" style="flex:1">Verschieben auf<input type="date" id="s-move" data-s="moveTo" value="${esc(SHEET.moveTo)}"></label><button class="btn" data-act="move-day" ${SHEET.moveTo ? '' : 'disabled'} style="align-self:end">Verschieben</button></div>
      <div class="row">${SHEET.confirmDel ? `<button class="btn danger" data-act="del-day-yes">${hit.week.single ? 'Wirklich löschen' : 'Wirklich zum Ruhetag machen'}</button><button class="btn ghost" data-act="del-day-no">Abbrechen</button>` : `<button class="btn danger" data-act="del-day">${hit.week.single ? 'Einheit löschen' : 'Zum Ruhetag machen'}</button>`}</div>
    </div></details>
  </div></div>`;
}

let KR = null; // open strength session: { old, date, title, min, notes }, old = its saved date
function openKraft(date) {
  const k = date && kraftOn(date);
  KR = k ? Object.assign({ old: date }, k) : { old: null, date: date || TODAY, title: 'Krafttraining', min: 40, notes: '' };
  renderKraft();
}
function renderKraft() {
  $('#overlay').innerHTML = !KR ? '' : `<div class="sheet-bg" data-act="close-kraft"><div class="sheet" role="dialog" aria-modal="true" aria-label="Krafttraining">
    <div class="sheet-top row" style="justify-content:space-between"><span class="eyebrow">Krafttraining</span><button class="btn ghost" data-act="close-kraft-btn" aria-label="Schließen">✕</button></div>
    <label class="f">Titel<input type="text" id="kr-title" data-kr="title" value="${esc(KR.title)}"></label>
    <div class="fgrid"><label class="f">Datum<input type="date" id="kr-date" data-kr="date" value="${esc(KR.date)}"></label>
    <label class="f">Dauer in Minuten<input type="number" id="kr-min" data-kr="min" min="5" max="240" value="${esc(KR.min)}" inputmode="numeric"></label></div>
    <label class="f">Übungen<textarea id="kr-notes" data-kr="notes" rows="7" placeholder="z. B. Kniebeugen 3×8, eine Übung pro Zeile">${esc(KR.notes)}</textarea></label>
    <div class="row"><button class="btn dark" data-act="save-kraft">Speichern</button>${KR.old ? '<button class="btn danger" data-act="del-kraft">Löschen</button>' : ''}</div>
  </div></div>`;
}
function saveKraft() {
  try {
    if (KR.date !== KR.old && kraftOn(KR.date)) throw new Error('An diesem Tag steht schon ein Krafttraining');
    setKraft(KR.date, { title: KR.title.trim(), min: KR.min, notes: KR.notes });
    if (KR.old && KR.old !== KR.date) removeKraft(KR.old);
    kraftDone('Krafttraining gespeichert');
  } catch (e) { toast(e.message); }
}
function kraftDone(msg) { KR = null; S.planUndo = null; renderKraft(); save('plan'); render(); toast(msg); } // undoing the coach would silently undo this too

// plan mutations (also used by the coach tools)
/** Week of the plan, outside of it the week with the single sessions */
function findWeekForDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(E.parseDate(date))) throw new Error('Datum als YYYY-MM-DD angeben');
  return (S.plan && S.plan.weeks.find(w => date >= w.start && date <= E.isoDate(E.addDays(w.start, 6)))) || singleWeek(date);
}
function setWorkout(date, fields) {
  const w = findWeekForDate(date);
  if (fields.dsl != null) {
    fields = { ...fields, dsl: withPaces(fields.dsl) };
    const e = E.validateDsl(fields.dsl); if (e) throw new Error('Ungültige Notation: ' + e);
    if (!rpPace() && /\b(RP|WK|RACE|HMT|MT)\b/i.test(fields.dsl)) throw new Error('Renntempo (RP, HMT, MT) gibt es nur mit Trainingsplan, bitte Zone oder Pace angeben');
  }
  let d = w.days.find(x => x.date === date);
  if (!d) { d = { date, dow: E.dowMon(date), type: 'easy', title: 'Lauf', dsl: 'RUN 40min Z2', notes: '' }; w.days.push(d); w.days.sort((a, b) => a.dow - b.dow); }
  ['title', 'dsl', 'notes', 'type'].forEach(k => { if (fields[k] != null) d[k] = k === 'type' && !TYPES.includes(fields[k]) ? d[k] : String(fields[k]); });
  annotate();
  return d;
}
function removeWorkout(date) {
  const w = findWeekForDate(date);
  const before = w.days.length; w.days = w.days.filter(x => x.date !== date);
  if (w.days.length === before) throw new Error('An diesem Tag ist keine Einheit geplant');
  annotate();
}
/** Drag and drop: from today on, not on days already run, races stay on their date */
function canMove(date) {
  if (date < TODAY || doneFor(date).length) return false;
  const w = findWeekForDate(date), d = w.days.find(x => x.date === date);
  return (w.single || date < S.plan.goal.raceDate) && (!d || d.type !== 'race');
}
function dropWorkout(from, to) {
  if (from === to || !canMove(from) || !canMove(to)) return;
  const r = moveWorkout(from, to), w = findWeekForDate(to);
  S.planUndo = null; // undoing the coach would silently undo this move too
  save('plan'); render();
  toast(`Einheit ${r}` + (!w.single && w.days.length > 6 && S.profile.daysPerWeek !== 7 ? `. Achtung: Woche ${w.index} hat jetzt keinen Ruhetag.` : ''));
}
function moveWorkout(from, to) {
  const wf = findWeekForDate(from), wt = findWeekForDate(to);
  const d = wf.days.find(x => x.date === from); if (!d) throw new Error('An diesem Tag ist keine Einheit geplant');
  const other = wt.days.find(x => x.date === to);
  wf.days = wf.days.filter(x => x !== d);
  if (other) { wt.days = wt.days.filter(x => x !== other); other.date = from; other.dow = E.dowMon(from); wf.days.push(other); }
  d.date = to; d.dow = E.dowMon(to); wt.days.push(d);
  [wf, wt].forEach(w => w.days.sort((a, b) => a.dow - b.dow));
  annotate();
  return other ? 'getauscht' : 'verschoben';
}

// ------------------------------------------------------------ export
async function offer(filename, bytes) {
  if (!CAP.downloads) { toast('Download ist in dieser Ansicht nicht verfügbar.'); return; }
  try { await CAP.downloads.save({ filename, data: new Blob([bytes], { type: 'application/zip' }) }); toast('Gespeichert: ' + filename); }
  catch (e) { if (e && e.code !== 'declined') toast(e && e.code === 'rate_limited' ? 'Ein Download-Dialog ist schon offen.' : 'Download nicht möglich.'); }
}
function exportDays(filter, name, plan = S.plan) {
  const z = zonesNow(); if (!z) { toast('Ohne Zonen kein Export möglich. Trage eine Bestleistung ein.'); return; }
  offer(name, E.exportBundle(plan, z, filter));
}
// ------------------------------------------------------------ check-in
let CK = null;
function openCheckin() {
  const t = latestCheckin();
  CK = t && t.date === TODAY ? Object.assign({}, t) : { date: TODAY, sleep: 3, fatigue: 3, soreness: 2, stress: 2, motivation: 4, pain: false, rhr: '', note: '' };
  renderCheckin();
}
function renderCheckin() {
  const ov = $('#overlay');
  if (!CK) { ov.innerHTML = ''; return; }
  const sl = (k, label, lo, hi) => `<div class="slider"><div class="lab"><span>${label}</span><b class="num" id="ckv-${k}">${CK[k]}</b></div><input type="range" min="1" max="5" step="1" id="ck-${k}" data-ck="${k}" value="${CK[k]}" aria-label="${label}"><div class="lab small muted"><span>${lo}</span><span>${hi}</span></div></div>`;
  ov.innerHTML = `<div class="sheet-bg" data-act="close-ck"><div class="sheet" role="dialog" aria-modal="true" aria-label="Check-in">
    <div class="sheet-top row" style="justify-content:space-between"><span class="eyebrow">Check-in · ${esc(fmtDate(TODAY, { weekday: 'long', day: 'numeric', month: 'long' }))}</span><button class="btn ghost" data-act="close-ck-btn" aria-label="Schließen">✕</button></div>
    <h2>Wie geht's dir heute?</h2>
    <div class="sliders">${sl('sleep', 'Schlaf', 'schlecht', 'sehr gut')}${sl('fatigue', 'Müdigkeit', 'frisch', 'platt')}${sl('soreness', 'Muskelkater / Beine', 'locker', 'schwer')}${sl('stress', 'Stress', 'entspannt', 'hoch')}${sl('motivation', 'Motivation', 'gering', 'hoch')}</div>
    <div class="fgrid"><label class="f">Ruhepuls (optional)<input type="number" id="ck-rhr" data-ck="rhr" value="${esc(CK.rhr)}" inputmode="numeric"></label>
    <label class="f" style="align-content:end"><span class="row" style="gap:8px"><input type="checkbox" id="ck-pain" data-ck="pain" ${CK.pain ? 'checked' : ''}> Schmerzen / Verletzungsgefühl</span></label></div>
    <label class="f">Notiz<textarea id="ck-note" data-ck="note" placeholder="z. B. Wade links zieht seit gestern, oder: Dienstag keine Zeit">${esc(CK.note)}</textarea></label>
    <div class="row"><button class="btn dark" data-act="save-ck">Speichern</button>${CAP.sample ? '<button class="btn primary" data-act="save-ck-coach">Speichern &amp; mit Coach besprechen</button>' : ''}</div>
  </div></div>`;
}
function saveCheckin() {
  const c = Object.assign({}, CK, { rhr: CK.rhr ? Number(CK.rhr) : null });
  S.checkins = S.checkins.filter(x => x.date !== c.date).concat([c]);
  CK = null; renderCheckin(); save('checkins');
  return c;
}

// ------------------------------------------------------------ view: Coach
/** Markdown of the coach as HTML: headings, lists, tables, quotes, code, bold, italic, links. Everything is escaped first */
function mdLite(t) {
  const inline = x => x.split(/(`[^`]+`)/).map((p, i) => i % 2 ? `<code>${p.slice(1, -1)}</code>` : p
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^\w*])\*(?![\s*])([^*]+?)\*(?![\w*])/g, '$1<i>$2</i>')).join('');
  const lines = esc(t).split('\n'), out = [];
  const take = re => { const r = []; while (lines.length && re.test(lines[0])) r.push(lines.shift()); return r; };
  const LIST = /^\s*(?:[-*•]|\d+[.)])\s+/, SEP = /^[\s|:-]+$/;
  while (lines.length) {
    const l = lines[0], h = /^\s*#{1,6}\s+(.*)/.exec(l);
    if (/^\s*```/.test(l)) { lines.shift(); const code = take(/^(?!\s*```)/); lines.shift(); out.push(`<pre>${code.join('\n')}</pre>`); }
    else if (/^\s*\|/.test(l)) {
      const rows = take(/^\s*\|/), cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => inline(c.trim()));
      const body = rows.slice(1).filter(r => !SEP.test(r));
      out.push(`<div class="tbl-wrap"><table><thead><tr>${cells(rows[0]).map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body.map(r => `<tr>${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    }
    else if (h) { lines.shift(); out.push(`<h4>${inline(h[1])}</h4>`); }
    else if (/^\s*([-*_])\s*(?:\1\s*){2,}$/.test(l)) { lines.shift(); out.push('<hr>'); }
    else if (LIST.test(l)) {
      const num = /^\s*(\d+)[.)]/.exec(l), items = take(num ? /^\s*\d+[.)]\s+|^\s{2,}\S/ : /^\s*[-*•]\s+|^\s{2,}\S/);
      out.push(`<${num ? `ol start="${num[1]}"` : 'ul'}>${items.map(x => `<li${/^\s{2,}/.test(x) ? ' class="sub"' : ''}>${inline(x.replace(LIST, ''))}</li>`).join('')}</${num ? 'ol' : 'ul'}>`);
    }
    else if (/^\s*&gt;/.test(l)) out.push(`<blockquote>${take(/^\s*&gt;/).map(x => inline(x.replace(/^\s*&gt;\s?/, ''))).join('<br>')}</blockquote>`);
    else { lines.shift(); if (l.trim()) out.push(`<p>${inline(l)}</p>`); }
  }
  return out.join('');
}
function viewCoach() {
  if (!curChat()) openChat(null);
  const ck = latestCheckin();
  const rd = ck && ck.date === TODAY ? E.readiness(ck, S.derived.metrics, S.profile.restHR) : null;
  const msgs = S.chat.map(m => `<div class="msg ${m.role === 'user' ? 'user' : m.role === 'sys' ? 'sys' : 'ai'}">${m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') : mdLite(m.content)}</div>`).join('');
  return `<div class="coach-h stack"><div class="row" style="justify-content:space-between"><h2>Coach</h2>
      <div class="row" style="gap:6px"><button class="btn ghost coach-i" data-act="coach-big" aria-label="${COACH === 'gross' ? 'Chat an die Seite' : 'Chat groß'}" title="${COACH === 'gross' ? 'An die Seite' : 'Groß'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${COACH === 'gross' ? 'M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7' : 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7'}"/></svg></button><button class="btn ghost coach-i" data-act="coach-min" aria-label="Chat minimieren" title="Minimieren"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button></div></div>
      <div class="row" style="gap:6px">${rd ? `<span class="pill ${rd.level === 'go' ? 'good' : rd.level === 'caution' ? 'warn' : 'bad'}">Tagesform ${rd.score}</span>` : ''}<button class="btn" data-act="checkin">${rd ? 'Check-in ändern' : 'Check-in'}</button><button class="btn" data-act="week-review" ${CAP.sample && !S.coachBusy ? '' : 'disabled'}>Woche auswerten</button></div>
      <div class="row chat-bar" style="gap:6px"><select id="chat-pick" aria-label="Gespeicherte Chats" ${S.coachBusy ? 'disabled' : ''}>${S.chats.slice().sort((a, b) => b.updated - a.updated).map(c => `<option value="${c.id}" ${c.id === S.chatId ? 'selected' : ''}>${c.items.length ? esc(chatLabel(c)) : 'Neuer Chat'}</option>`).join('')}</select>
        <button class="btn" data-act="chat-new" ${S.coachBusy || !S.chat.length ? 'disabled' : ''}>Neuer Chat</button>
        ${S.chat.length && !S.coachBusy ? (S.confirmChatDel ? '<button class="btn danger" data-act="chat-del-yes">Wirklich löschen</button><button class="btn ghost" data-act="chat-del-no">Abbrechen</button>' : '<button class="btn ghost" data-act="chat-del">Chat löschen</button>') : ''}</div>
      ${CAP.sample || !S.booted ? '' : '<div class="row"><span class="pill warn">Keine KI verbunden</span><button class="btn" data-act="goto" data-tab="daten">KI verbinden</button></div>'}
    </div>
    <div class="msgs" id="msgs">${msgs || `<div class="msg sys">Noch keine Nachrichten. Starte mit einem Check-in oder einer Frage.</div>`}${S.coachBusy ? '<div class="msg ai" id="ai-live"><span class="spin"></span> denkt nach …</div>' : ''}
      ${S.planUndo && !S.coachBusy ? `<div class="msg sys"><button class="btn" data-act="undo-plan">Änderungen des Coaches rückgängig machen</button></div>` : ''}</div>
    ${modelHtml()}<div class="composer"><textarea id="c-input" enterkeyhint="send" aria-label="Nachricht an den Coach" placeholder="Nachricht an den Coach …" ${CAP.sample ? '' : 'disabled'}></textarea>
      ${S.coachBusy ? '<button class="btn" data-act="coach-stop">Stopp</button>' : `<button class="btn primary" data-act="coach-send" ${CAP.sample ? '' : 'disabled'}>Senden</button>`}</div>`;
}
/** Coach column next to every view. Keeps the draft, the focus and the scroll position; no DOM change when nothing changed */
let MODELS = []; // what the connected AI offers: [{ id, name, efforts }], see web/lib/ki.ts
async function loadModels() {
  const style = srv() && srv().ai && srv().ai.active ? srv().ai.style : '';
  const list = style ? ((await api('/api/ki?modelle').catch(() => ({}))).models || []) : [];
  if (style === (srv().ai.active ? srv().ai.style : '')) { MODELS = list; if (S.booted) renderCoach(); }
}
const EFFORT = { low: 'niedrig', medium: 'mittel', high: 'hoch', xhigh: 'sehr hoch', max: 'maximal' };
function modelHtml() {
  if (!MODELS.length || !CAP.sample) return '';
  const { model, effort } = srv().ai.picked, m = MODELS.find(x => x.id === model) || MODELS[0], off = S.coachBusy ? 'disabled' : '';
  return `<div class="ai-pick"><select id="ai-model" aria-label="Modell" title="Modell${m.efforts.length ? '' : ' und Denkstufe'}, auch für Trainingspläne" ${off}>${MODELS.map(x => `<option value="${esc(x.id)}" ${x === m ? 'selected' : ''}>${esc(x.id || x.name !== 'Standard' ? x.name : 'Modell: Standard')}</option>`).join('')}</select>
      ${m.efforts.length ? `<select id="ai-effort" aria-label="Denkstufe" title="Denkstufe: höher ist gründlicher, dauert länger und verbraucht mehr" ${off}><option value="">Denkstufe: Standard</option>${m.efforts.map(x => `<option value="${x}" ${x === effort ? 'selected' : ''}>Denkstufe: ${EFFORT[x]}</option>`).join('')}</select>` : ''}</div>`;
}
async function pickModel(el) {
  const old = srv().ai.picked, model = el.id === 'ai-model' ? el.value : old.model, m = MODELS.find(x => x.id === model) || MODELS[0];
  const effort = el.id === 'ai-effort' ? el.value : m.efforts.includes(old.effort) ? old.effort : '';
  srv().ai.picked = { model, effort }; renderCoach();
  try { await api('/api/ki', send({ model, effort })); } catch (e) { srv().ai.picked = old; renderCoach(); toast(e.message); }
}
let coachHtml = '';
function renderCoach() {
  renderCoachSize();
  const html = viewCoach(); if (html === coachHtml) return;
  coachHtml = html;
  const i = $('#c-input'), m = $('#msgs'), draft = i ? i.value : '', focus = i && document.activeElement === i ? [i.selectionStart, i.selectionEnd] : null;
  const top = m && m.scrollHeight - m.scrollTop - m.clientHeight > 40 ? m.scrollTop : null; // null = was at the end, stays there
  $('#coach').innerHTML = html;
  const n = $('#c-input'); n.value = draft;
  if (focus) { n.focus({ preventScroll: true }); n.setSelectionRange(...focus); }
  if (top == null) scrollChat(); else $('#msgs').scrollTop = top;
}
// Chat window: 'seite' next to the page, 'gross' instead of it, 'klein' = only the logo of the AI. Narrow screens start small, there 'seite' covers the page
const narrow = matchMedia('(max-width:1099px)');
let COACH = narrow.matches ? 'klein' : localStorage.getItem('lw-coach') || 'seite';
narrow.addEventListener('change', () => setCoach(narrow.matches ? 'klein' : localStorage.getItem('lw-coach') || 'seite'));
function setCoach(size) {
  COACH = size; if (!narrow.matches && size !== 'gross') localStorage.setItem('lw-coach', size);
  renderCoach(); scrollChat();
}
const openCoach = () => { if (COACH === 'klein') setCoach('seite'); };
/** Going to another page: make room for it */
const clearCoach = () => { if (narrow.matches) setCoach('klein'); else if (COACH === 'gross') setCoach('seite'); };
function renderCoachSize() {
  $('.shell').dataset.coach = COACH; const fab = $('#coach-fab'), ai = (srv() || {}).ai || {}, k = ai.active && KIS.find(x => x.style === ai.style);
  fab.hidden = COACH !== 'klein'; fab.title = 'Coach öffnen'; fab.setAttribute('aria-label', 'Coach öffnen' + (k ? ` (${k.name})` : ''));
  const logo = `<span>${k ? k.logo.replace(/gem/g, 'fab') : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H11l-5 4v-4H4z"/></svg>'}</span>`;
  if (fab.dataset.logo !== logo) { fab.dataset.logo = logo; fab.innerHTML = logo; }
}

let coachCtl = null;
/** Talk about the training of a day, with everything done on it: the first two messages come from the app, so the coach knows which one (it loads splits with activity_details) */
function startActTalk(start, date) {
  const a = S.activities.find(x => start ? x.start === start : x.date === date && x.sport === 'run'); if (!a) return;
  if (S.coachBusy) { openCoach(); toast('Der Coach antwortet gerade noch.'); return; }
  const p = plannedOn(a.date), km = a.distance / 1000, all = S.activities.filter(x => x.date === a.date).sort((x, y) => (x.start || '') < (y.start || '') ? -1 : 1), one = all.length === 1 && a.sport === 'run';
  const content = !one ? `Lass uns über mein Training vom ${fmtDate(a.date, { day: '2-digit', month: '2-digit', year: 'numeric' })} sprechen:\n${all.map(x => `- ${SPORT_DE[x.sport] || x.sport}${x.name ? ` „${x.name}“` : ''}: ${actValues(x)}`).join('\n')}${p ? `\nGeplant war „${p.day.title}“.` : ''}` : `Lass uns über meinen Lauf vom ${fmtDate(a.date, { day: '2-digit', month: '2-digit', year: 'numeric' })} sprechen${a.name ? ` („${a.name}“)` : ''}: ${fmtNum(km, 2)} km in ${E.fmtTime(a.duration)}${km ? `, ${E.fmtPace(a.duration / km)}/km` : ''}${a.hr ? `, Ø Puls ${Math.round(a.hr)}` : ''}.${p ? ` Geplant war „${p.day.title}“.` : ''}`;
  const old = S.chats.find(c => c.items[0] && c.items[0].content === content);
  openChat(old ? old.id : null);
  if (!old) {
    const c = curChat(), t = Date.now();
    c.items.push({ role: 'user', content, t }, { role: 'assistant', content: one ? 'Gern. Wie hat er sich angefühlt, und was möchtest du dazu wissen?' : 'Gern. Wie hat es sich angefühlt, und was möchtest du dazu wissen?', t });
    c.updated = t; c.title = chatTitle(c); save('chat');
  }
  coachInput('');
}
/** Weekly review: the first question comes from the app, the coach evaluates after the answer (see "Wochenrückblick" in coach.md) */
function startWeekReview() {
  const mon = E.addDays(E.mondayOf(TODAY), E.dowMon(TODAY) >= 5 ? 0 : -7); // on weekends the current week, otherwise the last one
  const day = d => fmtDate(E.isoDate(d), { day: '2-digit', month: '2-digit', year: 'numeric' });
  openChat(null);
  const c = curChat(), t = Date.now();
  c.items.push({ role: 'user', content: `Werte meine Trainingswoche vom ${day(mon)} bis ${day(E.addDays(mon, 6))} aus.`, t },
    { role: 'assistant', content: 'Gern. Bevor ich auf die Zahlen schaue: Wie hat sich die Woche insgesamt angefühlt?', t });
  c.updated = t; c.title = chatTitle(c);
  save('chat'); coachInput('');
}
function coachInput(text) {
  openCoach(); renderCoach(); scrollChat();
  const i = $('#c-input'); i.value = text; i.focus({ preventScroll: true });
}
const REVIEW_TOOL = { name: 'save_week_review', description: 'Speichert das Fazit eines Wochenrückblicks. monday = Montag der ausgewerteten Woche (YYYY-MM-DD). Ersetzt einen früheren Rückblick derselben Woche.',
  inputSchema: { type: 'object', properties: { monday: { type: 'string' }, text: { type: 'string' } }, required: ['monday', 'text'] },
  execute: async i => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(i.monday) || !String(i.text || '').trim()) throw new Error('monday (YYYY-MM-DD) und text nötig');
    await userDoc('rueckblick-' + i.monday).set({ datum: TODAY, text: String(i.text) }); return { ok: true };
  } };
function coachTools(markChanged, signal) {
  const guard = fn => async input => { markChanged(); const r = await fn(input); save('plan'); return r; };
  const say = t => { const el = $('#ai-live'); if (el) el.innerHTML = `<span class="spin"></span> ${esc(t)}`; }, day = { type: 'string', description: 'YYYY-MM-DD' };
  return [
    { name: 'get_workouts', description: 'Liefert geplante Einheiten zwischen zwei Daten (YYYY-MM-DD, inklusive). Für Tage außerhalb der Übersicht im Kontext.', inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] },
      execute: i => plannedDays().filter(d => d.date >= String(i.from) && d.date <= String(i.to)).map(d => ({ date: d.date, type: d.type, title: d.title, dsl: d.dsl, km: d.estKm })) },
    { name: 'set_workout', description: 'Legt die Einheit an einem Datum an oder ändert sie, auch ohne Trainingsplan oder außerhalb davon. Felder: date, title, dsl (Workout-Notation), type (easy|long|quality|recovery|race), notes. Gibt die gespeicherte Einheit zurück.', inputSchema: { type: 'object', properties: { date: { type: 'string' }, title: { type: 'string' }, dsl: { type: 'string' }, type: { type: 'string' }, notes: { type: 'string' } }, required: ['date'] },
      execute: guard(i => { const d = setWorkout(String(i.date), i); return { ok: true, date: d.date, title: d.title, dsl: d.dsl, km: d.estKm }; }) },
    { name: 'remove_workout', description: 'Streicht die Einheit an einem Datum (im Plan wird daraus ein Ruhetag).', inputSchema: { type: 'object', properties: { date: { type: 'string' } }, required: ['date'] },
      execute: guard(i => { removeWorkout(String(i.date)); return { ok: true }; }) },
    { name: 'move_workout', description: 'Verschiebt eine Einheit auf ein anderes Datum. Liegt dort schon eine, werden beide getauscht.', inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] },
      execute: guard(i => ({ ok: true, result: moveWorkout(String(i.from), String(i.to)) })) },
    { name: 'change_volume', description: 'Ändert den Umfang kommender Planwochen um percent (10 = 10 % mehr, -15 = 15 % weniger), sofort und ohne KI. Lockere und lange Läufe werden länger oder kürzer, harte Einheiten bleiben, die Rennwoche bleibt. Ohne from und to der ganze restliche Plan. Liefert die Wochenkilometer vorher und jetzt; reached=false: der Wunsch passt nicht in die vorhandenen Läufe, dann mit change_plan umbauen.',
      inputSchema: { type: 'object', properties: { percent: { type: 'number' }, from: day, to: day }, required: ['percent'] }, execute: guard(changeVolume) },
    { name: 'change_plan', description: 'Baut kommende Wochen oder den ganzen restlichen Plan nach einem Wunsch um: andere Lauftage, härtere oder andere Einheiten, Urlaub, Krafttraining dazu, neue Zielzeit usw. wish = der vollständige Wunsch mit allen Vorgaben des Athleten in eigenen Worten, denn der Planer kennt den Chat nicht. from und to begrenzen den Zeitraum (eine Woche: Montag bis Sonntag), ohne sie gilt der ganze restliche Plan. target_time nur bei neuer Zielzeit. Dauert bis zu einigen Minuten, darum höchstens einmal pro Antwort aufrufen und zusammenhängende Wochen zusammenfassen. Liefert je Woche Kilometer vorher und jetzt.',
      inputSchema: { type: 'object', properties: { wish: { type: 'string' }, from: day, to: day, target_time: { type: 'string' } }, required: ['wish'] }, execute: guard(i => changePlan(i, signal, say)) },
    { name: 'create_plan', description: 'Erstellt einen vollständigen Trainingsplan bis zu einem Rennen und ersetzt einen vorhandenen. Distanz und Renndatum müssen vom Athleten stammen. wishes = alle Wünsche in eigenen Worten. long_run_day: 0=Mo … 6=So. Kommt created=false mit ask_athlete zurück, gib das dem Athleten weiter und frag ihn; nach seiner Zustimmung erneut aufrufen, bei einem ehrgeizigen Ziel mit confirmed=true. Dauert einige Minuten.',
      inputSchema: { type: 'object', properties: { distance_km: { type: 'number' }, race_date: day, target_time: { type: 'string', description: 'h:mm:ss oder mm:ss' }, start_date: day, name: { type: 'string' }, days_per_week: { type: 'integer' }, long_run_day: { type: 'integer' }, strength_per_week: { type: 'integer' }, wishes: { type: 'string' }, confirmed: { type: 'boolean' } }, required: ['distance_km', 'race_date'] },
      execute: guard(i => planFromChat(i, signal, say)) },
    { name: 'set_threshold_pace', description: 'Setzt die Schwellenpace des Athleten (pace = m:ss pro km) oder mit pace = "auto" zurück auf den berechneten Wert. Sie gilt überall in Laufwerk; alle Pace-Zonen und Einheiten mit Zonen-Ziel richten sich danach, fest eingetragene Paces nicht (dafür set_workout oder change_plan). Liefert die gespeicherte Schwellenpace und die neuen Zonen.', inputSchema: { type: 'object', properties: { pace: { type: 'string' } }, required: ['pace'] },
      execute: guard(async i => {
        const auto = i.pace === 'auto', v = auto ? null : E.parseTime(String(i.pace).replace(/\s*\/?\s*km$/, ''));
        if (!auto && !(v >= 150 && v <= 720)) throw new Error('pace als m:ss pro km angeben, zum Beispiel 4:05');
        S.profile.lt2Pace = v; derive(); save('profile');
        const z = zonesNow(); if (!z) throw new Error('Gespeichert, aber ohne Bestleistung oder Läufe gibt es noch keine Zonen');
        return { ok: true, threshold_pace: E.fmtPace(z.anchors.lt2Pace), zones: z.zones.map(q => `${q.id} ${q.paceSlow ? E.fmtPace(q.paceFast) + '–' + E.fmtPace(q.paceSlow) : 'langsamer als ' + E.fmtPace(q.paceFast)}`) };
      }) },
    { name: 'get_strength', description: 'Liefert geplantes Krafttraining zwischen zwei Daten.', inputSchema: { type: 'object', properties: { from: day, to: day }, required: ['from', 'to'] },
      execute: i => S.kraft.filter(k => k.date >= String(i.from) && k.date <= String(i.to)) },
    { name: 'set_strength', description: 'Legt Krafttraining an einem Datum an oder ändert es, auch an einem Tag mit Lauf. Steht nur im Kalender von Laufwerk, nicht auf der Uhr. min = Dauer in Minuten, exercises = Übungen mit Sätzen und Wiederholungen, eine pro Zeile.', inputSchema: { type: 'object', properties: { date: day, title: { type: 'string' }, min: { type: 'integer' }, exercises: { type: 'string' } }, required: ['date'] },
      execute: guard(i => ({ ok: true, ...setKraft(String(i.date), { title: i.title, min: i.min, notes: i.exercises }) })) },
    { name: 'remove_strength', description: 'Streicht das Krafttraining an einem Datum.', inputSchema: { type: 'object', properties: { date: day }, required: ['date'] }, execute: guard(i => { removeKraft(String(i.date)); return { ok: true }; }) }
  ];
}

/** Zugriff des Coaches auf Intervals.icu (Kalender, Uhr-Workouts, Lauf-Details); nur wenn verbunden */
async function api(url, init) {
  const r = await fetch(url, init); const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Fehler ' + r.status);
  return j;
}
const send = body => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function planWritten() { for (const q of [writeQueue.plan, writeQueue.einheiten]) while (q && (q.running || q.pending)) await (q.running || new Promise(r => setTimeout(r, 50))); }
function intervalsTools() {
  return [
    { name: 'intervals_calendar', description: 'Liest den Kalender in Intervals.icu zwischen zwei Daten (YYYY-MM-DD, höchstens ein Jahr). Liefert je Eintrag id, date, category (WORKOUT = geplantes Workout, das Intervals.icu an die Uhr bzw. Garmin Connect schickt; außerdem NOTE, RACE_A usw.), name und laufwerk (true = von Laufwerk gesendet).',
      inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] },
      execute: async i => (await api(`/api/quelle/kalender?from=${encodeURIComponent(i.from)}&to=${encodeURIComponent(i.to)}`)).events },
    { name: 'intervals_delete', description: 'Löscht Einträge aus dem Intervals.icu-Kalender per id (vorher mit intervals_calendar holen). Ob ein Workout danach auch aus Garmin Connect verschwindet, entscheidet Intervals.icu; der Athlet soll es dort prüfen. Workouts mit laufwerk=true kommen beim nächsten Senden zurück, solange die Einheit in Laufwerk geplant ist; dauerhaft weg nur mit remove_workout.',
      inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'integer' } } }, required: ['ids'] },
      execute: async i => api('/api/quelle/kalender', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: i.ids }) }) },
    { name: 'intervals_send_plan', description: 'Sendet die in Laufwerk geplanten Einheiten der nächsten Tage (aus dem Plan und einzelne) jetzt an Intervals.icu (von dort an die Uhr). Ohne diesen Aufruf passiert das erst beim nächsten Synchronisieren. Entfernt dort auch Laufwerk-Workouts, die in Laufwerk nicht mehr geplant sind.',
      inputSchema: { type: 'object', properties: {} },
      execute: async () => { await planWritten(); const k = await api('/api/quelle/plan', { method: 'POST' }); srv().connections.quelleLastUpload = new Date().toISOString(); return k; } },
    { name: 'activity_details', description: 'Details aller Aktivitäten (auch Rad und andere) an einem Datum (YYYY-MM-DD) aus Intervals.icu: hinterlegtes Workout (workout), Runden mit Pace und Puls (laps), Kilometer-Splits. Mit target sind die laps die wirklich gelaufenen Blöcke des Workouts, fastStepsRun von fastStepsPlanned sagt, wie viele geschafft sind: Danach beurteilst du die Einheit. Ohne target sind es Runden der Uhr, die spätestens nach 1 km enden: Gleich schnelle direkt hintereinander gehören zu einem Block, Reste von wenigen Sekunden zählen nicht.',
      inputSchema: { type: 'object', properties: { date: { type: 'string' } }, required: ['date'] },
      execute: async i => {
        const acts = S.activities.filter(a => a.date === String(i.date) && a.start).slice(0, 8);
        if (!acts.length) return { error: 'Keine Aktivität an diesem Tag' };
        return Promise.all(acts.map(a => api('/api/quelle/aktivitaet?start=' + encodeURIComponent(a.start))
          .then(d => ({ name: a.name, sport: a.sport, summary: d.summary, workout: d.workout, laps: d.laps, splits: d.splits }), e => ({ name: a.name, error: e.message }))));
      } }
  ];
}

async function coachSend(text) {
  text = String(text || '').trim();
  if (!text || !CAP.sample || S.coachBusy) return;
  if (!curChat()) openChat(null);
  const conv = curChat(), log = S.chat;
  log.push({ role: 'user', content: text, t: Date.now() });
  if (conv) { conv.updated = Date.now(); if (!conv.title) conv.title = chatTitle(conv); }
  S.coachBusy = true; S.planUndo = null;
  renderCoach(); scrollChat();
  coachCtl = new AbortController();
  const history = S.chat.filter(m => m.role === 'user' || m.role === 'assistant').slice(-12).map(m => ({ role: m.role, content: m.content }));
  while (history.length && history[0].role !== 'user') history.shift();
  let snapshot = null;
  const now = () => JSON.stringify({ plan: S.plan, single: S.single, kraft: S.kraft, threshold: S.profile.lt2Pace }), mark = () => { if (!snapshot) snapshot = now(); };
  const opts = { mode: 'coach', web: true, signal: coachCtl.signal, cache: false, onText: ({ text: t }) => { const el = $('#ai-live'), m = $('#msgs'); if (el) { const end = m.scrollHeight - m.scrollTop - m.clientHeight < 60; el.innerHTML = mdLite(t); if (end) scrollChat(); } } }; // reading further up is not interrupted
  const tools = CAP.tools ? [REVIEW_TOOL].concat(coachTools(mark, coachCtl.signal), srv()?.connections?.quelle ? intervalsTools() : []) : [];
  if (tools.length) opts.tools = tools;
  try {
    const res = await CAP.sample(history, opts); // the server adds system prompt + RAG context
    log.push({ role: 'assistant', content: res.text, t: Date.now() });
  } catch (e) {
    if (e && e.text) log.push({ role: 'assistant', content: e.text + (e.code === 'cancelled' ? '\n\n(gestoppt)' : '\n\n(unterbrochen)'), t: Date.now() });
    else if (!e || e.code !== 'cancelled') log.push({ role: 'sys', content: sampleErrText(e), t: Date.now() });
  } finally {
    S.coachBusy = false;
    if (conv) conv.updated = Date.now();
    if (snapshot === now()) snapshot = null; // the tool only asked back or failed
    if (snapshot) { S.planUndo = snapshot; toast('Coach hat Änderungen gespeichert'); }
    save('chat'); if (snapshot) render(); else renderCoach(); // the main view may hold a half-filled form
    scrollChat();
  }
}
function scrollChat() { const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight; }

// ------------------------------------------------------------ view: Daten
const EF = { dist: '5k', km: '', time: '', date: TODAY };
const HI = { kind: 'race', dist: 'm', km: '', time: '', date: TODAY };
let confirmWipe = false;
function maxHrHints() { return { measuredMax: S.activities.reduce((mx, a) => a.maxHr > mx ? a.maxHr : mx, 0), ageMax: S.profile.age ? Math.round(208 - 0.7 * S.profile.age) : null }; }
/** Profile fields for the settings and for the first start; data-p saves on change */
function profileFields(pre) {
  const p = S.profile, G = S.garmin || {}, fixed = v => v ? ' disabled' : '', { measuredMax, ageMax } = maxHrHints();
  return `<div class="fgrid">
      <label class="f">Name<input type="text" id="${pre}-name" data-p="name" data-text="1" value="${esc(p.name || '')}" autocomplete="off"></label>
      <label class="f">Alter (Jahre)<input type="number" id="${pre}-age" data-p="age" value="${p.age || ''}" min="10" max="99" inputmode="numeric"></label>
      <label class="f">Größe (cm)<input type="number" id="${pre}-height" data-p="heightCm" value="${p.heightCm || ''}" min="120" max="230" inputmode="numeric"></label>
      <label class="f">Gewicht (kg)<input type="number" id="${pre}-weight" data-p="weightKg" value="${p.weightKg || ''}" min="30" max="200" step="0.1" inputmode="decimal"></label>
      <label class="f">Max-HF<input type="number" id="${pre}-max" data-p="maxHR" value="${G.maxHr || p.maxHR || ''}"${fixed(G.maxHr)} placeholder="${measuredMax || ageMax || ''}" inputmode="numeric"></label>
      <label class="f">Ruhe-HF<input type="number" id="${pre}-rest" data-p="restHR" value="${G.restHr || p.restHR || ''}"${fixed(G.restHr)} inputmode="numeric"></label>
    </div>`;
}
function viewDaten() {
  const p = S.profile, acts = S.activities.slice().reverse();
  const paceVal = v => v ? E.fmtPace(v) : '';
  const G = S.garmin || {};
  const fixed = v => v ? ' disabled' : '';
  const opt = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`;
  const distOpts = cur => `${opt('5k', '5 km', cur)}${opt('10k', '10 km', cur)}${opt('hm', 'Halbmarathon', cur)}${opt('m', 'Marathon', cur)}${opt('custom', 'Andere', cur)}`;
  const { measuredMax, ageMax } = maxHrHints();
  return `<section class="card stack" style="gap:12px"><div><span class="eyebrow">Einstellungen</span><h2>Nutzerprofil</h2></div>
    ${profileFields('p')}
    <div class="small muted stack" style="gap:2px">
      ${measuredMax && !G.maxHr ? `<span>Höchste gemessene HF in deinen Aktivitäten: <b class="mono">${measuredMax}</b> (gemessen; die echte Max-HF kann höher liegen).</span>` : ''}
      ${ageMax && !G.maxHr ? `<span>Altersformel (Tanaka): <b class="mono">${ageMax}</b> (geschätzt, Streuung ±10 Schläge).</span>` : ''}
      ${G.restHr ? '' : '<span>Ruhepuls und Gewicht liefert die Datenquelle nicht – bitte selbst eintragen.</span>'}
    </div>
  </section>

  <section class="card stack" style="gap:12px"><h3>KI</h3>${kiHtml()}</section>
  <section class="card stack" style="gap:12px"><h3>Sprache</h3><select id="language" aria-label="Sprache" style="max-width:320px">${opt('', 'Systemsprache', p.language || '')}${opt('de', 'Deutsch', p.language)}${opt('en', 'English', p.language)}</select></section>
  ${connectionsHtml()}
  ${umzugHtml()}
  ${updateHtml()}

  <div class="grid g2">
  <section class="card stack" style="gap:12px"><div><span class="eyebrow">Physiologie</span><h3>Schwellen</h3></div>
    <p class="small muted">Leer lassen = Schätzung aus deinen Läufen (grau). Nur eintragen, wenn du Labor- oder Feldtestwerte hast.</p>
    <div class="fgrid">
      <label class="f">LTHR (Schwellen-HF)<input type="number" id="p-lthr" data-p="lthr" value="${G.ltHr || p.lthr || ''}"${fixed(G.ltHr)} placeholder="${S.derived.zones && S.derived.zones.anchors.lthr ? S.derived.zones.anchors.lthr : ''}" inputmode="numeric"></label>
      <label class="f">LT1-Pace<input type="text" id="p-lt1" data-p="lt1Pace" data-pace="1" value="${paceVal(p.lt1Pace)}" placeholder="${S.derived.zones ? E.fmtPace(S.derived.zones.anchors.lt1Pace) : 'm:ss'}"></label>
      <label class="f">Schwellenpace (LT2)<input type="text" id="p-lt2" data-p="lt2Pace" data-pace="1" value="${paceVal(p.lt2Pace)}" placeholder="${S.derived.zones ? E.fmtPace(S.derived.zones.anchors.lt2Pace) : 'm:ss'}"></label>
      <label class="f">Typischer Wochenumfang km<input type="number" id="p-wk" data-p="weeklyKm" value="${p.weeklyKm || ''}" placeholder="${fmtNum(S.derived.metrics.kmWeekAvg12)}" inputmode="numeric"></label>
    </div>
  </section>

  <section class="card stack" style="gap:12px"><div><span class="eyebrow">Leistungsdiagnostik</span><h3>Bestleistungen</h3></div>
    <div class="tbl-wrap"><table><thead><tr><th>Datum</th><th>Strecke</th><th class="num">Zeit</th><th>Quelle</th><th></th></tr></thead><tbody>
    ${S.derived.efforts.map((e, i) => `<tr><td class="mono">${esc(e.date || '–')}</td><td>${esc(E.distLabel(e.distance))}</td><td class="num mono">${E.fmtTime(e.time)}</td><td class="small muted">${e.source === 'activity' ? 'automatisch' : e.source === 'pb' ? 'bestätigt' : e.source === 'garmin' ? '' : 'manuell'}</td><td>${e.source !== 'manual' && e.source !== 'pb' ? '' : `<button class="btn ghost small" data-act="del-effort" data-i="${i}" aria-label="Löschen">✕</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Noch keine.</td></tr>'}
    </tbody></table></div>
    <div class="fgrid">
      <label class="f">Strecke<select id="ef-dist" data-ef="dist">${distOpts(EF.dist)}</select></label>
      ${EF.dist === 'custom' ? `<label class="f">km<input type="text" id="ef-km" data-ef="km" value="${esc(EF.km)}"></label>` : ''}
      <label class="f">Zeit<input type="text" id="ef-time" data-ef="time" placeholder="h:mm:ss / mm:ss" value="${esc(EF.time)}"></label>
      <label class="f">Datum<input type="date" id="ef-date" data-ef="date" value="${esc(EF.date)}"></label>
    </div>
    <div class="row"><button class="btn dark" data-act="add-effort">Bestleistung hinzufügen</button></div>
  </section>
  </div>

  <div class="grid g2">
  <section class="card stack" style="gap:12px"><div><span class="eyebrow">Kontext</span><h3>Vergangene Wettkämpfe &amp; Pläne</h3></div>
    <div class="tbl-wrap"><table><thead><tr><th>Ende</th><th>Art</th><th>Strecke</th><th class="num">Zeit</th><th></th></tr></thead><tbody>
    ${(p.history || []).map((h, i) => `<tr><td class="mono">${esc(h.date)}</td><td>${h.kind === 'plan' ? 'Plan beendet' : 'Wettkampf'}</td><td>${esc(E.distLabel(h.distance))}</td><td class="num mono">${h.time ? E.fmtTime(h.time) : '–'}</td><td><button class="btn ghost small" data-act="del-hist" data-i="${i}" aria-label="Löschen">✕</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Keine Einträge.</td></tr>'}
    </tbody></table></div>
    <div class="fgrid">
      <label class="f">Art<select id="hi-kind" data-hi="kind">${opt('race', 'Wettkampf', HI.kind)}${opt('plan', 'Trainingsplan beendet', HI.kind)}</select></label>
      <label class="f">Strecke / Ziel<select id="hi-dist" data-hi="dist">${distOpts(HI.dist)}</select></label>
      ${HI.dist === 'custom' ? `<label class="f">km<input type="text" id="hi-km" data-hi="km" value="${esc(HI.km)}"></label>` : ''}
      <label class="f">Datum<input type="date" id="hi-date" data-hi="date" value="${esc(HI.date)}"></label>
      <label class="f">Zeit (optional)<input type="text" id="hi-time" data-hi="time" value="${esc(HI.time)}" placeholder="h:mm:ss"></label>
    </div>
    <div class="row"><button class="btn dark" data-act="add-hist">Eintrag hinzufügen</button></div>
  </section>

  <section class="card stack" style="gap:12px"><div class="card-h" style="margin:0"><div><span class="eyebrow">Letzte Aktivitäten</span><h3>${S.activities.length} gesamt</h3></div>
    <div class="row">
    ${confirmWipe ? `<button class="btn danger" data-act="wipe-yes">Alle Daten löschen</button><button class="btn ghost" data-act="wipe-no">Abbrechen</button>` : `<button class="btn danger" data-act="wipe">Alles löschen</button>`}</div></div>
    <div class="tbl-wrap"><table><thead><tr><th>Datum</th><th>Name</th><th class="num">km</th><th class="num">Zeit</th><th class="num">Pace</th><th class="num">HF</th></tr></thead><tbody>
    ${acts.slice(0, 15).map(a => `<tr><td class="mono">${esc(fmtDate(a.date, { day: '2-digit', month: '2-digit', year: '2-digit' }))}</td><td>${a.race ? '<span class="pill warn plain">WK</span> ' : ''}${esc(a.name || (a.sport === 'run' ? 'Lauf' : a.sport))}</td><td class="num mono">${fmtNum(a.distance / 1000, 1)}</td><td class="num mono">${E.fmtTime(a.duration)}</td><td class="num mono">${a.sport === 'run' && a.distance ? E.fmtPace(a.duration / (a.distance / 1000)) : '–'}</td><td class="num mono">${a.hr ? Math.round(a.hr) : '–'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Keine Aktivitäten.</td></tr>'}
    </tbody></table></div>
  </section>
  </div>`;
}

// Full-stack mode: the Next.js server sets window.LAUFWERK_SERVER and provides /api routes
const srv = () => window.LAUFWERK_SERVER || null;
function connRow(name, ok, action, extra, words) {
  const [yes, no] = words || ['verbunden', 'nicht verbunden'];
  return `<div class="row" style="justify-content:space-between;border-bottom:1px solid var(--line);padding-block:10px"><div class="row" style="gap:10px"><b>${name}</b><span class="pill ${ok ? 'good' : 'neutral'}">${ok ? yes : no}</span>${extra || ''}</div><div class="row">${action}</div></div>`;
}
function connectionsHtml() {
  const sv = srv();
  const c = (sv && sv.connections) || {};
  const when = t => t ? `<span class="small muted">${esc(new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</span>` : '';
  const gm = sv ? connRow('Intervals.icu' + (c.quelleName ? ` <span class="small muted">${esc(c.quelleName)}</span>` : ''), c.quelle,
      c.quelle ? `<button class="btn" data-act="gm-sync" ${GM.busy ? 'disabled' : ''}>${GM.busy ? '<span class="spin"></span>' : 'Synchronisieren'}</button><button class="btn" data-act="gm-disconnect" ${GM.busy ? 'disabled' : ''}>Trennen</button>` : '',
      c.quelleLastSync ? ' ' + when(c.quelleLastSync) : '')
    + (c.quelle ? `<p class="small muted" style="margin-top:8px">Synchronisieren holt neue Aktivitäten und legt die geplanten Einheiten der nächsten 14 Tage als Workouts („LW · …“) in deinen Intervals.icu-Kalender; von dort gehen sie an deine Uhr. Geänderte Einheiten werden ersetzt, nichts doppelt; eigene Workouts bleiben unberührt. ${c.quelleLastUpload ? 'Zuletzt gesendet: ' + esc(new Date(c.quelleLastUpload).toLocaleString('de-DE')) : ''}</p>` : `<div style="margin-top:8px">${gmConnectHtml()}</div>`) : '';
  return `<section class="card"><h3 style="margin-bottom:6px">Verbindungen</h3><div>
    <div><div class="eyebrow" style="margin-top:6px">Trainingsdaten</div>${gm}</div>
  </div></section>`;
}
async function reloadFromServer() { await loadStored(); derive(); render(); }

// ------------------------------------------------------------ KI wählen (Start und Einstellungen)
const KIS = [
  { style: 'codex-cli', name: 'ChatGPT', with: 'mit deinem ChatGPT-Konto', logo: '<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"/></svg>' },
  { style: 'claude-cli', name: 'Claude', with: 'mit deinem Claude-Abo', logo: '<svg viewBox="0 0 24 24" fill="#D97757" aria-hidden="true"><path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/></svg>' },
  { style: 'gemini-cli', name: 'Gemini', with: 'mit deinem Google-Konto', logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><path id="gem" d="M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z"/><linearGradient gradientUnits="userSpaceOnUse" id="gem1" x1="7" x2="11" y1="15.5" y2="12"><stop stop-color="#08B962"/><stop offset="1" stop-color="#08B962" stop-opacity="0"/></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="gem2" x1="8" x2="11.5" y1="5.5" y2="11"><stop stop-color="#F94543"/><stop offset="1" stop-color="#F94543" stop-opacity="0"/></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="gem3" x1="3.5" x2="17.5" y1="13.5" y2="12"><stop stop-color="#FABC12"/><stop offset=".46" stop-color="#FABC12" stop-opacity="0"/></linearGradient></defs><use href="#gem" fill="#3186FF"/><use href="#gem" fill="url(#gem1)"/><use href="#gem" fill="url(#gem2)"/><use href="#gem" fill="url(#gem3)"/></svg>' }
];
const KI = { job: null, run: 0 }; // job: state of the setup on the server, see web/lib/ki.ts
function kiHtml() {
  const ai = (srv() || {}).ai || {}, j = KI.job, k = j && KIS.find(x => x.style === j.style);
  if (j && !j.error) {
    const [title, text] = { pruefen: [`${k.name} wird geprüft …`, ''],
      installieren: [`${k.name} wird eingerichtet …`, 'Laufwerk installiert das offizielle Programm des Anbieters. Das kann ein paar Minuten dauern.'],
      anmelden: ['Im Browser anmelden', `Melde dich dort bei ${k.name} an und bestätige den Zugriff. Hier geht es dann von selbst weiter.`] }[j.step];
    return `<div class="stack" role="status"><div class="row" style="gap:10px"><span class="ki-logo">${k.logo}</span><b>${title}</b><span class="spin"></span></div>
      ${text ? `<p class="small ink2">${text}</p>` : ''}${/^https:/.test(j.url) ? `<p class="small"><a href="${esc(j.url)}" target="_blank" rel="noopener">Kein Browser geöffnet? Anmeldeseite öffnen</a></p>` : ''}
      <div class="row"><button class="btn ghost" data-act="ki-cancel">Abbrechen</button></div></div>`;
  }
  const own = ai.active && !KIS.some(x => x.style === ai.style);
  return `<div class="kis">${KIS.map(x => { const on = ai.active && ai.style === x.style; return `<button class="ki" data-act="ki" data-style="${x.style}" aria-pressed="${on}"><span class="ki-logo">${x.logo}</span><span class="ki-t"><b>${x.name}</b><span class="small muted">${x.with}</span></span>${on ? '<span class="pill good">ausgewählt</span>' : ''}</button>`; }).join('')}</div>
    ${j ? `<div class="note warn stack" style="gap:6px" role="alert"><span>${esc(j.error)}</span><details><summary class="small">Von Hand einrichten</summary><p class="small">Diese Zeilen nacheinander im Programm ${/Win/.test(navigator.platform) ? 'PowerShell' : 'Terminal'} eingeben, danach hier noch einmal auswählen:</p>${j.manual.map(c => `<p><code class="kbd">${esc(c)}</code></p>`).join('')}</details></div>` : ''}
    ${own ? `<p class="small muted">Gerade verbunden: ${esc(ai.model)} (${esc(ai.host)}) aus der Einstellungsdatei.</p>` : ''}
    <p class="small muted">Die Anmeldung läuft auf der Seite des Anbieters, dein Passwort bekommt Laufwerk nicht. Fehlt das offizielle Programm dafür (Codex, Claude Code oder Antigravity CLI), installiert Laufwerk es.</p>
    ${START ? '<div class="row"><button class="btn" data-act="ki-none">Ohne KI nutzen oder später einrichten</button></div>' : ai.active ? '<div class="row"><button class="btn ghost" data-act="ki-none">KI trennen</button></div>' : ''}`;
}
async function kiSend(style) { return (await api('/api/ki', send({ style }))).job; }
async function kiChanged() {
  await refreshMe(); CAP.sample = await window.claude.use('sample'); CAP.tools = !!CAP.sample; loadModels();
  if (START && START.step === 1) startIntervals(); else render();
}
async function kiPick(style) {
  const run = ++KI.run, name = KIS.find(x => x.style === style).name;
  KI.job = { style, step: 'pruefen', url: '', error: '', manual: [] }; render();
  try {
    let job = await kiSend(style);
    while (job && !job.error) {
      await new Promise(r => setTimeout(r, 700));
      if (run !== KI.run) return; // cancelled
      try { job = (await api('/api/ki')).job; } catch (e) { if (e instanceof TypeError) continue; throw e; }
      if (run !== KI.run) return;
      if (job && JSON.stringify(job) !== JSON.stringify(KI.job)) { KI.job = job; render(); }
    }
    if (job) { KI.job = job; render(); return; }
    await refreshMe(); if (run !== KI.run) return;
    if (srv().ai.style !== style) throw new Error('Die Anmeldung wurde unterbrochen. Bitte noch einmal starten.');
    KI.job = null; await kiChanged(); toast(`${name} ist verbunden`);
  } catch (e) { if (run === KI.run) { KI.job = { style, error: e.message, manual: [] }; render(); } }
}
async function kiStop(none) {
  KI.run++; KI.job = null;
  try { if (none) { await kiSend('keine'); await kiChanged(); } else { render(); await api('/api/ki', { method: 'DELETE' }); } } catch (e) { toast(e.message); }
}

// ------------------------------------------------------------ erster Start: drei Schritte statt der Oberfläche
let START = null; // { step: 1 KI, 2 Intervals.icu, 3 Profil }; profile.start = 'offen' until all are done
function startNeeded() {
  const p = S.profile, c = (srv() || {}).connections || {};
  return p.start ? p.start === 'offen' : !c.quelle && !S.activities.length && !(p.efforts || []).length && !p.age && !plannedDays().length && !S.chats.some(x => x.items.length);
}
function openStart() {
  const { ai, connections: c } = srv();
  START = { step: !ai.chosen ? 1 : !c.quelle ? 2 : 3 };
  if (!S.profile.start) { S.profile.start = 'offen'; save('profile'); }
  render();
}
/** Step 2 opens the registration in the browser; the link in the text helps when a browser blocks that */
function startIntervals() {
  if (srv().connections.quelle) START.step = 3;
  else { START.step = 2; window.open('https://intervals.icu/signup', '_blank', 'noopener'); }
  render();
}
function renderStart() {
  const n = START.step, key = JSON.stringify([n, n === 1 && [KI.job, srv().ai], n === 2 && GMC]);
  if (START.key === key) return; // keeps what is being typed
  START.key = key;
  const steps = [
    ['KI verbinden', 'Dein Coach, der auch die Trainingspläne schreibt.', () => kiHtml()],
    ['Intervals.icu verbinden', 'Bringt deine Läufe hierher und Workouts auf deine Uhr.', () => `<p class="small ink2">Die Registrierung öffnet sich in deinem Browser. Falls nicht: <a href="https://intervals.icu/signup" target="_blank" rel="noopener">Seite öffnen</a></p>${gmConnectHtml()}<div class="row"><button class="btn ghost" data-act="start-skip">Später verbinden</button></div>`],
    ['Dein Profil', 'Damit Coach und Pläne zu dir passen.', () => `<p class="small ink2">Was du nicht weißt, lässt du leer. Alles lässt sich später in den Einstellungen ändern.</p>${profileFields('q')}<p class="small muted">Liefert deine Uhr eigene Werte für Max-HF und Ruhe-HF, gelten diese.</p><div class="row"><button class="btn primary" data-act="start-done">Fertig</button></div>`]
  ];
  $('#start').innerHTML = `<div class="start-in">${BRAND}<div class="stack" style="gap:6px;justify-items:center;text-align:center"><h1>Willkommen bei Laufwerk</h1><p class="ink2">In drei Schritten bist du startklar.</p></div>
    <ol class="start-steps">${steps.map(([title, text, body], i) => { const st = i + 1 < n ? 'done' : i + 1 > n ? 'later' : 'now';
      return `<li class="card start-step ${st}"${st === 'now' ? ' aria-current="step"' : ''}><span class="start-n">${i + 1}</span><h2>${title}</h2>${st === 'now' ? body() : `<p class="small">${st === 'later' ? text : [srv().ai.active, srv().connections.quelle][i] ? 'Erledigt' : 'Übersprungen, geht später in den Einstellungen'}</p>`}</li>`; }).join('')}</ol>
    <p class="small ink2" style="text-align:center">Du nutzt Laufwerk schon auf einem anderen Gerät? <label class="btn small">Umzugsdatei übernehmen<input class="off" type="file" id="mv-file" accept=".laufwerk"></label><br>Die Datei bekommst du dort unter Einstellungen → Umzug.</p></div>`;
  const f = $('#start .now input, #start .now button'); if (f && n > 1) f.focus({ preventScroll: true });
}
const BRAND = '<div class="brand"><span class="lane" aria-hidden="true"></span><b>Laufwerk</b></div>';
/** The three bars of the logo and the runner who knocks them over */
function runAnim() {
  const leg = c => `<g class="bein ${c}"><path d="M25 42v15"/><g class="wade"><path d="M25 57v13h5"/></g></g>`, arm = c => `<g class="arm ${c}"><path d="M31 22l-1 11 9 5"/></g>`;
  return `<div class="start-bars" aria-hidden="true"><i></i><i></i><i></i><div class="start-run"><svg viewBox="0 0 54 72">${leg('gegen')}${arm('')}<circle cx="37" cy="8" r="7"/><path d="M32 21l-7 21"/>${leg('')}${arm('gegen')}</svg></div></div>`;
}
function startDone() {
  document.activeElement.blur(); // a half-typed field still saves
  S.profile.start = 'fertig'; save('profile');
  $('#start').innerHTML = `<div class="start-go" role="status">${runAnim()}<h2>${S.profile.name ? `Los geht’s, ${esc(S.profile.name)}` : 'Los geht’s'}</h2></div>`;
  setTimeout(() => { S.tab = 'heute'; closeStart(true); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1200 : 3500);
}
/** Shows the normal interface; until then it is covered and not reachable by keyboard */
/** Three quick clicks on the logo open the game. The second and third land on the runner of the first */
const TAPS = { n: 0, t: 0 };
function thirdTap() {
  const t = performance.now(); TAPS.n = t - TAPS.t < 600 ? TAPS.n + 1 : 1; TAPS.t = t; if (TAPS.n < 3) return false;
  TAPS.n = 0; openGame(); return true;
}
/** The record is kept with the profile: the desktop app has another address after every start, and with it an empty localStorage */
function openGame() {
  if (START || $('.spiel')) return; if ($('#lauf')) $('#lauf').remove();
  const rest = $$('.top,.shell,#coach-fab'), best = () => S.profile.game || 0; rest.forEach(x => { x.inert = true; });
  localStorage.setItem('lw-spiel', best());
  window.LaufSpiel.open(() => { rest.forEach(x => { x.inert = false; }); $('.top .brand').focus({ preventScroll: true }); },
    async n => { if (n > best()) { S.profile.game = n; save('profile'); } return ''; },
    () => best() ? [{ uid: 'du', points: best(), name: 'Du' }] : []);
}
/** Click on the logo: the runner once more, in front of the open page */
function playRun() {
  if (thirdTap() || $('#lauf')) return;
  const el = document.createElement('div'); el.id = 'lauf'; el.className = 'lauf'; el.innerHTML = runAnim();
  const end = () => { document.removeEventListener('keydown', esc); el.classList.add('weg'); setTimeout(() => el.remove(), 450); }, esc = e => { if (e.key === 'Escape') { e.stopPropagation(); end(); } };
  el.onclick = () => { if (!thirdTap() && TAPS.n === 1) end(); }; document.addEventListener('keydown', esc, true); document.body.append(el);
  setTimeout(end, matchMedia('(prefers-reduced-motion: reduce)').matches ? 1200 : 3300);
}
function closeStart(fade) {
  const el = $('#start'); START = null; $$('.top,.shell,#coach-fab').forEach(x => { x.inert = false; });
  render(); window.scrollTo(0, 0);
  if (!fade) { el.hidden = true; return; }
  el.classList.add('weg'); setTimeout(() => { el.hidden = true; el.innerHTML = ''; }, 500);
}

// Datenquelle Intervals.icu (verbindet Garmin, Coros, Polar, Suunto …): busy = false | 'down' | 'up'
const GM = { busy: false, tried: 0 };
function gmButtons() {
  const box = $('#gm-btns'); const sv = srv();
  if (!box) return;
  box.hidden = !(sv && sv.connections && sv.connections.quelle);
  const b = box.querySelector('button');
  if (b) { b.disabled = !!GM.busy; b.innerHTML = GM.busy ? '<span class="spin"></span> synchronisiert …' : '<span aria-hidden="true">⇅</span> Synchronisieren'; }
}
// Verbinden: Athleten-ID und API-Schlüssel gehen einmal an den Server und werden nur dort gespeichert
const GMC = { busy: false, err: '' };
function gmConnectHtml() {
  return `<div class="stack">${START ? '' : '<b>Intervals.icu verbinden</b>'}
    <ol class="small muted" style="margin:0;padding-left:18px">
      <li>Kostenloses Konto bei <a href="https://intervals.icu/signup" target="_blank" rel="noopener">intervals.icu</a> anlegen.</li>
      <li>Dort unter Einstellungen → Verbindungen deine Uhr verbinden (Garmin, Coros, Polar, Suunto …; Strava-Aktivitäten gibt Intervals.icu nicht weiter), für Workouts auf der Uhr „Geplante Trainingseinheiten hochladen“ aktivieren.</li>
      <li>In den <a href="https://intervals.icu/settings" target="_blank" rel="noopener">Einstellungen</a> ganz unten unter „Developer Settings“ einen API-Schlüssel erzeugen und hier eintragen.</li>
    </ol>
    <input id="gmc-key" type="password" placeholder="API-Schlüssel" autocomplete="off" aria-label="API-Schlüssel">
    <button class="btn primary" style="justify-self:start;align-self:start" data-act="gm-connect" ${GMC.busy ? 'disabled' : ''}>${GMC.busy ? '<span class="spin"></span> prüft …' : 'Verbinden'}</button>${GMC.err ? `<p class="small" style="color:var(--bad)">${esc(GMC.err)}</p>` : ''}</div>`;
}
async function refreshMe() { const me = await (await fetch('/api/me')).json(); Object.assign(srv(), { connections: me.connections, ai: me.ai }); }
async function gmConnect() {
  if (GMC.busy) return;
  const body = { athleteId: '0', key: ($('#gmc-key') || {}).value }; // 0 = Athlet des Schlüssels
  GMC.busy = true; GMC.err = ''; render();
  try {
    const r = await fetch('/api/quelle/verbinden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Fehler');
    await refreshMe(); GMC.busy = false; gmButtons(); toast('Intervals.icu verbunden' + (j.name ? ': ' + j.name : ''));
    if (START) START.step = 3;
    return gmSync();
  } catch (e) { GMC.err = e.message; }
  GMC.busy = false; render();
}
async function gmDisconnect() {
  if (!confirm('Verbindung zu Intervals.icu trennen? Der API-Schlüssel wird gelöscht, deine übernommenen Aktivitäten bleiben.')) return;
  await fetch('/api/quelle/verbinden', { method: 'DELETE' });
  await refreshMe(); gmButtons(); render(); toast('Intervals.icu getrennt');
}
/** Beim Öffnen und bei der Rückkehr zum Fenster: neue Läufe holen, ohne zu stören und ohne etwas zu senden */
async function autoLoad() {
  const c = (srv() || {}).connections || {};
  if (START || !S.booted || !c.quelle || GM.busy || Date.now() - GM.tried < 15 * 60000 || Date.now() - Date.parse(c.quelleLastSync || 0) < 15 * 60000) return;
  GM.tried = Date.now(); GM.busy = 'down'; gmButtons();
  try {
    const j = await api('/api/quelle/laden', { method: 'POST' });
    if (!j.syncError) c.quelleLastSync = new Date().toISOString();
    if (j.added || j.updated) await reloadFromServer();
    if (j.added) toast(j.added === 1 ? 'Eine neue Aktivität geladen' : `${j.added} neue Aktivitäten geladen`);
    else if (j.syncError) toast('Intervals.icu: ' + j.syncError);
  } catch (e) { toast('Intervals.icu: ' + e.message); }
  finally { GM.busy = false; gmButtons(); }
}
// ------------------------------------------------------------ pull down on the phone: new activities, then the whole page again
let pull = null; // { x, y, d }: where the finger started and how far the circle has come down
const PULL = 64;
function showPull(d, run) {
  const el = $('#ptr'); el.hidden = !d; el.classList.toggle('an', !!run); el.style.transform = `translateY(${d}px) rotate(${run ? 0 : d * 4}deg)`; el.style.opacity = Math.min(1, d / PULL);
}
async function pullRefresh() {
  const busy = () => { showPull(0); toast('Gerade nicht möglich: Es läuft noch etwas, oder im Chat steht eine ungesendete Nachricht.'); };
  if (!idle() || GM.busy) return busy();
  showPull(PULL, true); GM.busy = 'down'; gmButtons();
  let msg = 'Aktualisiert';
  try {
    const { connections } = await api('/api/me'); // server not reachable: keep the page
    if (connections.quelle) {
      const j = await api('/api/quelle/laden', { method: 'POST' }).catch(e => ({ syncError: e.message }));
      if (j.added) msg += j.added === 1 ? ' · eine neue Aktivität' : ` · ${j.added} neue Aktivitäten`;
      if (j.syncError) msg += ' · Intervals.icu: ' + j.syncError;
    }
    if (!idle()) return busy();
    sessionStorage.setItem('lw-neu', msg); loadAgain();
  } catch { showPull(0); toast('Laufwerk ist gerade nicht erreichbar'); }
  finally { GM.busy = false; gmButtons(); }
}
document.addEventListener('touchstart', e => {
  const t = e.target;
  pull = e.touches.length === 1 && window.scrollY <= 0 && $('#ptr').hidden && t.closest('main,.top') && !t.closest('.tabs,input,select,textarea') ? { x: e.touches[0].clientX, y: e.touches[0].clientY, d: 0 } : null;
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!pull) return;
  const dx = Math.abs(e.touches[0].clientX - pull.x), dy = e.touches[0].clientY - pull.y;
  if (e.touches.length > 1 || window.scrollY > 0 || (!pull.d && dx > dy)) { pull = null; showPull(0); return; }
  pull.d = Math.max(0, Math.min(dy / 2, PULL + 16)); showPull(pull.d);
}, { passive: true });
document.addEventListener('touchend', () => { const p = pull; pull = null; if (p && p.d) { if (p.d >= PULL) pullRefresh(); else showPull(0); } });
document.addEventListener('touchcancel', () => { if (pull) { pull = null; showPull(0); } });
// Keyboard of the phone: it lies over the page, so chat and windows end above it
if (window.visualViewport) {
  const vv = window.visualViewport, root = document.documentElement;
  const fit = () => {
    const kb = root.clientHeight - vv.height, open = vv.scale < 1.05 && kb > 120, was = root.classList.contains('kb');
    root.classList.toggle('kb', open); root.style.setProperty('--vt', `${vv.offsetTop}px`); root.style.setProperty('--kb', `${Math.max(0, kb - vv.offsetTop)}px`);
    if (open && !was && document.activeElement === $('#c-input')) scrollChat();
  };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
}
// Back button and back swipe of the phone: close what is open, then to the overview, only then out of Laufwerk
if (matchMedia('(pointer:coarse)').matches) {
  history.scrollRestoration = 'manual'; // closing a window must not move the page
  document.addEventListener('click', () => { if (S.booted && !START && history.state !== 'lw') history.pushState('lw', ''); }, true);
  window.addEventListener('popstate', () => {
    const top = $('.spiel') || $('.sheet-bg') || COACH !== 'klein' && narrow.matches;
    if (top) ($('.spiel') || document).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    else if (S.tab !== 'heute') { S.tab = 'heute'; render(); window.scrollTo(0, 0); }
  });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { newDay(); catchUp(); autoLoad(); } });
const typing = () => { const e = document.activeElement; return !!e && /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && !!e.closest('#main'); };
/** Midnight passed while Laufwerk is open: every view shows the new day. Waits while something is being filled in */
function newDay() {
  const now = E.isoDate(new Date()), old = TODAY;
  if (now === old || !S.booted || START || CK || SHEET || typing()) return;
  TODAY = now;
  if (CAL.month === old.slice(0, 7)) CAL.month = now.slice(0, 7);
  [[W, 'start'], [EF, 'date'], [HI, 'date']].forEach(([o, k]) => { if (o[k] === old) o[k] = now; });
  derive(); annotate(); render(); autoLoad();
}
setInterval(newDay, 20000);
window.addEventListener('focus', autoLoad);
/** Ein Klick: neue Aktivitäten holen, dann geplante Einheiten (14 Tage) als Workouts an Intervals.icu senden, von dort gehen sie an die Uhr */
async function gmSync() {
  if (GM.busy) return;
  GM.busy = 'down'; S.syncing = true; gmButtons(); render();
  const msgs = [];
  try {
    const j = await api('/api/quelle/laden', { method: 'POST' });
    if (!j.syncError) srv().connections.quelleLastSync = new Date().toISOString();
    msgs.push(j.added === 1 ? 'eine neue Aktivität' : j.added ? `${j.added} neue Aktivitäten` : 'keine neuen Aktivitäten');
    if (j.updated) msgs.push(`${j.updated} aktualisiert`);
    if (j.hidden) msgs.push(`${j.hidden} aus Strava gibt Intervals.icu nicht weiter`);
    if (j.syncError) msgs.push('noch unvollständig, bitte später erneut synchronisieren: ' + j.syncError);
    if (j.metricsError) msgs.push('Leistungswerte nicht geladen: ' + j.metricsError);
    S.syncing = false; await reloadFromServer();
    // also with nothing planned: sessions deleted here disappear there
    GM.busy = 'up'; gmButtons();
    await planWritten();
    const k = await api('/api/quelle/plan', { method: 'POST' });
    srv().connections.quelleLastUpload = new Date().toISOString();
    const err = (k.errors || []).length;
    msgs.push(k.created || k.deleted ? `${k.created} Workouts gesendet${k.deleted ? `, ${k.deleted} entfernt` : ''}` : plannedDays().some(d => d.date >= TODAY) ? 'Einheiten aktuell' : 'nichts zu senden');
    if (err) msgs.push(`${err} Einheit(en) nicht übertragbar: ${k.errors.map(x => x.date + ' ' + x.error).join('; ')}`);
    toast('Intervals.icu: ' + msgs.join(' · '));
  } catch (e) { toast('Intervals.icu: ' + (msgs.length ? msgs.join(' · ') + ' · ' : '') + e.message); }
  finally { GM.busy = false; S.syncing = false; gmButtons(); render(); }
}

function distFrom(sel, km) { return sel === 'custom' ? (parseFloat(String(km).replace(',', '.')) || 0) * 1000 : E.DISTANCES[sel]; }

// ------------------------------------------------------------ Umzug: alles als eine Datei auf ein anderes Gerät
// ------------------------------------------------------------ updates, only in the desktop app (desktop/preload.js)
const UPD = { current: '', version: null, busy: '', msg: '' };
function updateHtml() {
  if (!window.laufwerkApp) return '';
  return `<section class="card stack" style="gap:12px" id="update"><h3>Version</h3>
    <div class="row"><span>Laufwerk <b class="mono">${esc(UPD.current || '…')}</b></span>
    ${UPD.version ? `<button class="btn primary" data-act="upd-install" ${UPD.busy ? 'disabled' : ''}>Auf ${esc(UPD.version)} aktualisieren</button>` : `<button class="btn" data-act="upd-check" ${UPD.busy ? 'disabled' : ''}>Nach Updates suchen</button>`}
    <span class="small" id="upd-msg" role="status">${esc(UPD.busy || UPD.msg)}</span></div></section>`;
}
const updDraw = () => { const el = $('#update'); if (el) el.outerHTML = updateHtml(); };
const say = window.LW_SAY || (s => s); // messages of the desktop app are German, see messages.js
async function updCheck(quiet) {
  UPD.busy = 'sucht …'; updDraw();
  const r = await window.laufwerkApp.checkUpdate();
  UPD.busy = ''; UPD.msg = r.error ? (quiet ? '' : say(r.error)) : r.version ? '' : quiet ? '' : 'Du hast die neueste Version.';
  if (!r.error) Object.assign(UPD, { current: r.current, version: r.version });
  updDraw();
  if (quiet && r.version) toast(`Laufwerk ${r.version} ist da: Einstellungen → Version`);
}
async function updInstall() {
  if (S.coachBusy || S.aiBusy) { toast('Die KI arbeitet gerade noch.'); return; }
  UPD.busy = 'lädt …'; UPD.msg = ''; updDraw();
  while (Object.values(writeQueue).some(q => q.running || q.pending)) await new Promise(r => setTimeout(r, 50));
  const r = await window.laufwerkApp.installUpdate();
  UPD.busy = r.error ? '' : 'Laufwerk startet neu …'; UPD.msg = say(r.error || ''); updDraw();
}

function umzugHtml() {
  return `<section class="card stack" style="gap:12px"><h3>Umzug auf ein anderes Gerät</h3>
    <p class="small ink2">Überträgt dein ganzes Laufwerk: Profil, Trainingsplan, Einheiten, Aktivitäten, Bestzeiten, Check-ins und Chats.</p>
    <div class="grid g2">
      <div class="stack"><b>1. Von hier mitnehmen</b><p class="small muted">Speichert alles in einer Datei. Bring sie auf das andere Gerät.</p><div class="row"><button class="btn dark" data-act="mv-out" ${CAP.downloads ? '' : 'disabled'}>Umzugsdatei speichern</button></div></div>
      <div class="stack"><b>2. Hier übernehmen</b><p class="small muted">Bestehendes Profil importieren.</p><div class="row"><label class="btn">Umzugsdatei auswählen<input class="off" type="file" id="mv-file" accept=".laufwerk"></label></div></div>
    </div></section>`;
}
const allWritten = async () => { for (const q of Object.values(writeQueue)) while (q.running || q.pending) await (q.running || new Promise(r => setTimeout(r, 50))); };
async function moveOut() {
  try {
    await allWritten();
    const r = await fetch('/api/umzug'); if (!r.ok) throw new Error('Speichern nicht möglich');
    await CAP.downloads.save({ filename: `laufwerk-${TODAY}.laufwerk`, data: await r.blob() }); toast('Umzugsdatei gespeichert');
  } catch (e) { toast(e.message || 'Speichern nicht möglich'); }
}
async function moveIn(file) {
  if (!file) return;
  if ((S.activities.length || plannedDays().length) && !confirm('Alles hier durch den Stand aus der Datei ersetzen? Dein Profil, dein Plan, deine Aktivitäten und Chats auf diesem Gerät werden überschrieben.')) return;
  try {
    toast('Wird übernommen …'); await allWritten();
    const j = await api('/api/umzug', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file });
    sessionStorage.setItem('lw-umzug', 'Umzug fertig, alles ist übernommen' + (j.oldWorkoutsLeft ? '. Früher von hier gesendete Workouts bitte in Intervals.icu selbst löschen.' : ''));
    S.tab = 'heute'; loadAgain();
  } catch (e) { toast(e.message); }
}

// ------------------------------------------------------------ render & events
function render() {
  if (START) return renderStart();
  const main = $('#main');
  $$('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === S.tab)));
  const v = S.tab === 'heute' ? viewHeute() : S.tab === 'kalender' ? viewKalender() : S.tab === 'plan' ? viewPlan() : viewDaten();
  main.innerHTML = `<div class="view">${v}</div>`;
  renderCoach();
  gmButtons();
  if (S.tab === 'heute') {
    bindChart('fit', CHART_DATA.fit || [], r => `<b>${esc(fmtDate(r.date))}</b><br>Fitness ${fmtNum(r.ctl)} · Ermüdung ${fmtNum(r.atl)} · Form ${fmtNum(r.tsb)}`, 'line');
    bindChart('bar-tsb', CHART_DATA.fit || [], r => `<b>${esc(fmtDate(r.date))}</b> · Form ${fmtNum(r.tsb)}`, 'bar');
    bindChart('bar-wk', CHART_DATA.wk || [], r => `<b>Woche ab ${esc(fmtDate(r.w.week, { day: '2-digit', month: '2-digit' }))}</b><br>${fmtNum(r.w.km, 1)} km · ${r.w.runs} Läufe · längster ${fmtNum(r.w.longest, 1)} km`, 'bar');
  }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-tab]');
  if (!el) return;
  if (el.classList.contains('tab')) { S.tab = el.dataset.tab; SHEET = null; clearCoach(); renderSheet(); render(); window.scrollTo(0, 0); return; }
  const act = el.dataset.act;
  // overlay backdrop closes only on direct backdrop click
  if ((act === 'close-sheet' || act === 'close-ck' || act === 'close-act' || act === 'close-kraft') && e.target !== el) return;
  switch (act) {
    case 'coach-open': openCoach(); { const i = $('#c-input'); if (i) i.focus({ preventScroll: true }); } break;
    case 'coach-min': setCoach('klein'); $('#coach-fab').focus({ preventScroll: true }); break;
    case 'coach-big': setCoach(COACH === 'gross' ? 'seite' : 'gross'); $('#coach [data-act=coach-big]').focus({ preventScroll: true }); break;
    case 'goto': S.tab = el.dataset.tab; SHEET = null; CK = null; clearCoach(); renderSheet(); render(); window.scrollTo(0, 0); break;
    case 'open-day': openDay(el.dataset.date); break;
    case 'close-sheet': case 'close-sheet-btn': SHEET = null; renderSheet(); break;
    case 'checkin': openCheckin(); break;
    case 'close-ck': case 'close-ck-btn': CK = null; renderCheckin(); break;
    case 'save-ck': saveCheckin(); render(); toast('Check-in gespeichert'); break;
    case 'save-ck-coach': {
      const c = saveCheckin(); const r = E.readiness(c, S.derived.metrics, S.profile.restHR);
      render(); openCoach();
      coachSend(`Check-in heute: Schlaf ${c.sleep}/5, Müdigkeit ${c.fatigue}/5, Beine ${c.soreness}/5, Stress ${c.stress}/5, Motivation ${c.motivation}/5${c.pain ? ', Schmerzen' : ''}${c.note ? '. ' + c.note : ''}. Tagesform ${r.score}/100. Passt das heutige Training so?`);
      break;
    }
    case 'make-plan-ai': makePlanAI(); break;
    case 'ai-stop': if (aiCtl) aiCtl.abort(); break;
    case 'new-plan': W.confirmNew = true; render(); break;
    case 'new-plan-no': W.confirmNew = false; render(); break;
    case 'new-plan-yes': S.plan = null; S.vorlage = null; W.confirmNew = false; S.planUndo = null; save(['plan', 'vorlage']); render(); break;
    case 'suggest-yes': W.target = E.fmtTime(W.suggest.time); W.suggest = null; W.sure = 'ok'; makePlanAI(); break;
    case 'hard-yes': W.suggest = null; W.sure = 'hard'; makePlanAI(); break;
    case 'suggest-no': W.suggest = null; render(); { const f = $('#w-target'); if (f) f.focus(); } break;
    case 'adjust': W.adjust = !W.adjust; render(); break;
    case 'adjust-go': W.adjust = false; render(); openChat(null); coachInput(ADJUST[Number(el.dataset.i)][1]); break;
    case 'week-coach': { const w = S.plan.weeks.find(x => x.index === Number(el.dataset.week)), d = x => fmtDate(E.isoDate(x), { day: '2-digit', month: '2-digit', year: 'numeric' }); openChat(null); coachInput(`Ändere Woche ${w.index} (${d(E.parseDate(w.start))} bis ${d(E.addDays(w.start, 6))}): `); break; }
    case 'kraft': openKraft(el.dataset.date); break;
    case 'close-kraft': case 'close-kraft-btn': KR = null; renderKraft(); break;
    case 'save-kraft': saveKraft(); break;
    case 'del-kraft': removeKraft(KR.old); kraftDone('Krafttraining gelöscht'); break;
    case 'toggle-past': W.showPast = !W.showPast; render(); break;
    case 'export-plan': exportDays(null, `laufwerk-${E.safeName(S.plan.goal.name)}-plan.zip`); break;
    case 'export-week': { const n = Number(el.dataset.week); exportDays((d, w) => w.index === n, `laufwerk-woche-${n}.zip`); break; }
    case 'export-day': { const dt = SHEET.date; exportDays(d => d.date === dt, `laufwerk-${dt}.zip`, { id: 'einheit', rpPace: rpPace(), weeks: [{ days: [plannedOn(dt).day] }] }); break; }
    case 'save-day': try { setWorkout(SHEET.date, { title: SHEET.title, dsl: SHEET.dsl, notes: SHEET.notes, type: SHEET.type }); save('plan'); render(); renderSheet(); toast('Einheit gespeichert'); } catch (err) { toast(err.message); } break;
    case 'move-day': try { const r = moveWorkout(SHEET.date, SHEET.moveTo); SHEET.date = SHEET.moveTo; SHEET.moveTo = ''; save('plan'); render(); renderSheet(); toast('Einheit ' + r); } catch (err) { toast(err.message); } break;
    case 'del-day': SHEET.confirmDel = true; renderSheet(); break;
    case 'del-day-no': SHEET.confirmDel = false; renderSheet(); break;
    case 'del-day-yes': try { removeWorkout(SHEET.date); SHEET = null; renderSheet(); save('plan'); render(); toast('Einheit entfernt'); } catch (err) { toast(err.message); } break;
    case 'coach-send': { const i = $('#c-input'); const v = i.value; i.value = ''; coachSend(v); break; }
    case 'week-review': startWeekReview(); break;
    case 'act-coach': ACT = null; renderAct(); startActTalk(el.dataset.start, el.dataset.date); break;
    case 'coach-workout': openChat(null); coachInput('Leg mir eine einzelne Einheit an: '); break;
    case 'day-coach': {
      const { day } = plannedOn(SHEET.date);
      SHEET = null; renderSheet(); openChat(null);
      coachInput(`Ändere die Einheit am ${fmtDate(day.date, { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })} („${day.title}“): `); break;
    }
    case 'coach-stop': if (coachCtl) coachCtl.abort(); break;
    case 'chat-new': S.confirmChatDel = false; openChat(null); save('chat'); renderCoach(); break;
    case 'chat-del': S.confirmChatDel = true; renderCoach(); break;
    case 'chat-del-no': S.confirmChatDel = false; renderCoach(); break;
    case 'gm-connect': gmConnect(); break;
    case 'gm-disconnect': gmDisconnect(); break;
    case 'chat-del-yes': S.confirmChatDel = false; S.chats = S.chats.filter(c => c.id !== S.chatId); openChat(null); save('chat'); render(); toast('Chat gelöscht'); break;
    case 'undo-plan': if (S.planUndo) { const { threshold, ...old } = JSON.parse(S.planUndo); Object.assign(S, old); S.planUndo = null; if (threshold !== S.profile.lt2Pace) { S.profile.lt2Pace = threshold; derive(); save('profile'); } save('plan'); render(); toast('Änderungen zurückgenommen'); } break;
    case 'pb-accept': { const c = pbList().find(x => x.act === el.dataset.k); if (c) pbTake(c.act, c.distance, c.time); break; }
    case 'pb-edit': { const c = pbList().find(x => x.act === el.dataset.k); if (c) { PB = { k: c.act, km: String(c.distance / 1000).replace('.', ','), time: E.fmtTime(c.time), date: c.date }; render(); } break; }
    case 'pb-cancel': PB = null; render(); break;
    case 'pb-save': {
      const distance = (parseFloat(String(PB.km).replace(',', '.')) || 0) * 1000, time = E.parseRaceTime(PB.time, distance);
      if (!(distance > 0) || !(time > 0)) { toast('Bitte Strecke und Zeit angeben.'); break; }
      if (!PB.date || PB.date > E.isoDate(new Date())) { toast('Bitte ein gültiges Datum angeben.'); break; }
      pbTake(el.dataset.k, distance, time, PB.date); break;
    }
    case 'pb-dismiss': {
      const c = pbList().find(x => x.act === el.dataset.k); if (!c) break;
      S.profile.pbDismissed = (S.profile.pbDismissed || []).concat([{ distance: c.distance, time: c.time, act: c.act }]);
      save('profile'); render(); break;
    }
    case 'add-effort': {
      const distance = distFrom(EF.dist, EF.km), time = E.parseRaceTime(EF.time, distance);
      if (!(distance > 0) || !(time > 0)) { toast('Bitte Strecke und Zeit angeben.'); break; }
      S.profile.efforts = (S.profile.efforts || []).concat([{ distance, time, date: EF.date, source: 'manual' }]);
      EF.time = ''; derive(); save('profile'); render(); toast('Bestleistung gespeichert'); break;
    }
    case 'del-effort': {
      const e0 = S.derived.efforts[Number(el.dataset.i)];
      S.profile.efforts = (S.profile.efforts || []).filter(x => !(x.distance === e0.distance && x.time === e0.time && x.date === e0.date));
      derive(); save('profile'); render(); break;
    }
    case 'add-hist': {
      const distance = distFrom(HI.dist, HI.km); if (!(distance > 0) || !HI.date) { toast('Bitte Strecke und Datum angeben.'); break; }
      const t = HI.time ? E.parseRaceTime(HI.time, distance) : null;
      S.profile.history = (S.profile.history || []).concat([{ kind: HI.kind, distance, date: HI.date, time: t > 0 ? t : null }]);
      if (HI.kind === 'race' && t > 0) S.profile.efforts = (S.profile.efforts || []).concat([{ distance, time: t, date: HI.date, source: 'manual' }]);
      HI.time = ''; derive(); save('profile'); render(); toast('Eintrag gespeichert'); break;
    }
    case 'del-hist': S.profile.history.splice(Number(el.dataset.i), 1); derive(); save('profile'); render(); break;
    case 'open-act': openAct(el.dataset.start, el.dataset.date); break;
    case 'close-act': case 'close-act-btn': ACT = null; renderAct(); break;
    case 'avail': {
      const a = Array.isArray(S.profile.availability) ? S.profile.availability.slice() : [null, null, null, null, null, null, null];
      const i = Number(el.dataset.dow); a[i] = a[i] === el.dataset.v ? null : el.dataset.v;
      S.profile.availability = a.some(v => v) ? a : null; save('profile'); render(); break;
    }
    case 'avail-reset': S.profile.availability = null; save('profile'); render(); break;
    case 'gm-sync': gmSync(); break;
    case 'ki': kiPick(el.dataset.style); break;
    case 'ki-cancel': kiStop(); break;
    case 'lauf': playRun(); break;
    case 'mv-out': moveOut(); break;
    case 'upd-check': updCheck(); break;
    case 'upd-install': updInstall(); break;
    case 'ki-none': kiStop(true); break;
    case 'start-skip': START.step = 3; render(); break;
    case 'start-done': startDone(); break;
    case 'cal-prev': CAL.month = shiftMonth(CAL.month, -1); render(); break;
    case 'cal-next': CAL.month = shiftMonth(CAL.month, 1); render(); break;
    case 'cal-today': CAL.month = TODAY.slice(0, 7); render(); break;
    case 'wipe': confirmWipe = true; render(); break;
    case 'wipe-no': confirmWipe = false; render(); break;
    case 'wipe-yes':
      confirmWipe = false; S.activities = []; S.plan = null; S.single = { weeks: [] }; S.kraft = []; S.vorlage = null; S.checkins = []; S.chats = []; openChat(null); S.profile = Object.assign({}, DEFAULT_PROFILE);
      save(['activities', 'plan', 'vorlage', 'checkins', 'chat', 'profile', 'rueckblicke']); derive(); render(); toast('Alle Daten gelöscht'); break;
  }
});

let DRAG = null;
const dropCell = e => DRAG && e.target.closest ? e.target.closest('[data-drop]') : null;
const clearDrop = () => $$('.drop-on').forEach(x => x.classList.remove('drop-on'));
document.addEventListener('dragstart', e => {
  const el = e.target.closest && e.target.closest('[draggable][data-date]'); if (!el) return;
  DRAG = el.dataset.date; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-laufwerk', DRAG); // not text: the chat input would take it
});
document.addEventListener('dragover', e => {
  const c = dropCell(e); clearDrop(); if (!c) return;
  e.preventDefault(); if (c.dataset.drop !== DRAG) c.classList.add('drop-on');
});
document.addEventListener('drop', e => {
  const c = dropCell(e); if (!c) return;
  e.preventDefault(); const from = DRAG; DRAG = null; dropWorkout(from, c.dataset.drop);
});
document.addEventListener('dragend', () => { DRAG = null; clearDrop(); });
// By finger: hold a session until it lifts off, then drag it; a quick swipe still scrolls. Near the edges the page moves along.
let HOLD = null; // { el, from, x, y, timer, ghost, moved }
function holdEnd() {
  const h = HOLD; if (!h) return; HOLD = null;
  clearTimeout(h.timer); h.el.draggable = true; h.el.classList.remove('lifted'); if (h.ghost) h.ghost.remove(); clearDrop();
}
const holdCell = h => { const el = document.elementFromPoint(h.x, h.y); return el && el.closest('[data-drop]'); };
function holdLift() {
  const h = HOLD, w = Math.min(h.el.offsetWidth, 260); pull = null;
  h.ghost = h.el.cloneNode(true); h.ghost.classList.add('held'); h.ghost.style.width = w + 'px'; document.body.append(h.ghost);
  h.el.classList.add('lifted'); if (navigator.vibrate) navigator.vibrate(15);
  const step = () => {
    if (HOLD !== h) return;
    if (!h.el.isConnected) return holdEnd(); // the page was redrawn meanwhile
    if (h.moved) window.scrollBy(0, h.y < 120 ? -7 : h.y > window.innerHeight - 120 ? 7 : 0);
    h.ghost.style.transform = `translate(${Math.max(4, Math.min(h.x - w / 2, window.innerWidth - w - 4))}px,${h.y - h.ghost.offsetHeight - 16}px)`;
    const c = holdCell(h); clearDrop(); if (c && c.dataset.drop !== h.from) c.classList.add('drop-on');
    requestAnimationFrame(step);
  };
  step();
}
$('#main').addEventListener('touchstart', e => {
  holdEnd(); const el = e.target.closest('[draggable=true][data-date]'); if (!el || e.touches.length > 1) return;
  el.draggable = false; // the phone's own dragging would take over
  HOLD = { el, from: el.dataset.date, x: e.touches[0].clientX, y: e.touches[0].clientY, timer: setTimeout(holdLift, 350) };
}, { passive: true });
$('#main').addEventListener('touchmove', e => {
  const h = HOLD, t = e.touches[0]; if (!h) return;
  if (!h.ghost) { if (Math.hypot(t.clientX - h.x, t.clientY - h.y) > 10) holdEnd(); return; }
  e.preventDefault(); h.moved = h.moved || Math.hypot(t.clientX - h.x, t.clientY - h.y) > 4; h.x = t.clientX; h.y = t.clientY;
}, { passive: false });
$('#main').addEventListener('touchend', e => {
  const h = HOLD, c = h && h.moved && holdCell(h); holdEnd();
  if (h && h.moved) e.preventDefault(); // no click: it would open the session
  if (c) dropWorkout(h.from, c.dataset.drop);
});
$('#main').addEventListener('touchcancel', holdEnd);
$('#main').addEventListener('contextmenu', e => { if (HOLD) e.preventDefault(); });

document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.w != null) { W[t.dataset.w] = t.value; W.suggest = W.sure = null; }
  if (t.dataset.kr != null && KR) KR[t.dataset.kr] = t.value;
  if (t.dataset.s != null && SHEET) SHEET[t.dataset.s] = t.value;
  if (t.dataset.ef != null) EF[t.dataset.ef] = t.value;
  if (t.dataset.pb != null && PB) PB[t.dataset.pb] = t.value;
  if (t.dataset.hi != null) HI[t.dataset.hi] = t.value;
  if (t.dataset.ck != null && CK) { CK[t.dataset.ck] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? Number(t.value) : t.value; const o = $('#ckv-' + t.dataset.ck); if (o) o.textContent = t.value; }
});
// Leaving a field fires `change` while the mouse is still down on the next button: redrawing right then would replace
// that button and lose the click. So the redraw waits for the click and puts the focus back where it was.
let pressed = false, redraw = null;
function afterClick(draw) {
  redraw = () => {
    redraw = null; const id = (document.activeElement || {}).id; draw();
    const el = id && document.getElementById(id); if (el && el !== document.activeElement) el.focus({ preventScroll: true });
  };
  if (!pressed) setTimeout(() => redraw && redraw());
}
document.addEventListener('pointerdown', () => { pressed = true; }, true);
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => { pressed = false; setTimeout(() => redraw && redraw()); }, true));
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'chat-pick') { if (!S.coachBusy) { S.confirmChatDel = false; openChat(t.value); save('chat'); renderCoach(); scrollChat(); } return; }
  if (t.id === 'language') { S.profile.language = t.value || null; save('profile'); allWritten().then(loadAgain); return; }
  if (t.id === 'mv-file') { moveIn(t.files[0]); t.value = ''; return; }
  if (t.id === 'ai-model' || t.id === 'ai-effort') { pickModel(t); return; }
  if (t.dataset.w != null && (t.tagName === 'SELECT' || t.type === 'date' || t.dataset.w === 'target' || t.dataset.w === 'wish')) afterClick(render);
  if (t.dataset.s != null && SHEET && (t.dataset.s === 'dsl' || t.dataset.s === 'moveTo' || t.dataset.s === 'type')) afterClick(renderSheet);
  if ((t.dataset.ef != null || t.dataset.hi != null) && t.tagName === 'SELECT') afterClick(render);
  if (t.dataset.p != null) {
    const k = t.dataset.p; let v = t.value.trim();
    if (t.dataset.text) { S.profile[k] = v; save('profile'); return; }
    if (t.dataset.pace) v = v ? E.parseTime(v) : null; else if (k === 'daysPerWeek' || k === 'longRunDay' || k === 'strengthPerWeek') v = v === '' ? null : Number(v); else v = v ? Number(v) : null;
    if (v !== null && (!isFinite(v) || t.dataset.pace && (v < 150 || v > 720))) { toast('Ungültiger Wert'); return; }
    S.profile[k] = v; derive(); save('profile'); afterClick(render);
  }
});
document.addEventListener('toggle', e => { if (e.target.id === 's-edit' && SHEET) SHEET.editOpen = e.target.open; }, true);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ACT) { ACT = null; renderAct(); return; }
  if (e.key === 'Escape' && (SHEET || CK || KR)) { SHEET = null; CK = null; KR = null; renderSheet(); renderCheckin(); }
  else if (e.key === 'Escape') clearCoach();
  if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'c-input') { e.preventDefault(); const v = e.target.value; e.target.value = ''; coachSend(v); }
});
$$('.tab').forEach(t => t.addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const tabs = $$('.tab'); const i = tabs.indexOf(t); const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; n.focus(); n.click();
}));

// ------------------------------------------------------------ boot
(function boot() {
  const hash = (location.hash || '').slice(1);
  if (['heute', 'kalender', 'plan', 'coach', 'daten', 'einstellungen'].includes(hash)) S.tab = hash === 'einstellungen' ? 'daten' : hash === 'coach' ? 'heute' : hash;
  new ResizeObserver(([x]) => document.documentElement.style.setProperty('--top', x.target.offsetHeight + 'px')).observe($('.top'));
  $$('.top,.shell,#coach-fab').forEach(x => { x.inert = true; }); // the start screen covers it until everything is loaded
  derive();
  initCapabilities().then(loadStored).then(() => {
    derive(); S.booted = true;
    const moved = sessionStorage.getItem('lw-umzug'); sessionStorage.removeItem('lw-umzug');
    if (moved && !(srv().ai.chosen && srv().connections.quelle)) { S.profile.start = 'offen'; save('profile'); } // credentials do not move along: the start screen asks for them
    if (moved) toast(moved);
    if (startNeeded()) openStart(); else { closeStart(); if (hash === 'coach') openCoach(); autoLoad(); }
    loadModels();
    if (window.laufwerkApp) { window.laufwerkApp.onProgress(n => { UPD.busy = n < 100 ? `lädt … ${n} %` : 'wird installiert …'; const el = $('#upd-msg'); if (el) el.textContent = UPD.busy; }); updCheck(true); }
    setSync('synchronisiert');
    const fresh = sessionStorage.getItem('lw-neu'); sessionStorage.removeItem('lw-neu'); if (fresh) toast(fresh);
  }).catch(err => { console.warn(err); closeStart(); setSync('Server nicht erreichbar'); toast('Laufwerk-Server nicht erreichbar – Seite neu laden, wenn er läuft.'); });
})();

})();
