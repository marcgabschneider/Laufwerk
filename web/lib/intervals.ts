/*
 * Datenquelle Intervals.icu (https://intervals.icu, API: https://intervals.icu/api/v1/docs).
 *
 * Intervals.icu verbindet selbst Garmin, Coros, Strava, Polar, Suunto, Wahoo usw. Laufwerk liest
 * dort Aktivitäten und Leistungswerte und schreibt den Plan als Workouts in den Kalender; die
 * Weitergabe an die Uhr übernimmt Intervals.icu.
 *
 * Zugang pro Nutzer: Athleten-ID (oder 0) und persönlicher API-Schlüssel, abgelegt in
 * users/<id>/.laufwerk/intervals.json. Der Schlüssel verlässt den Server nie Richtung Browser.
 * Optional (.env.local): LAUFWERK_UPLOAD_DAYS – Tage ab heute, die als Workouts gesendet werden (Standard 14)
 */
import type { Lang } from './lang';
import crypto from 'crypto';
import fs from 'fs';
import E, { Activity } from './engine';
import { getDoc, setDoc, readJson, writeJson, removeFile, currentUser, dataPath } from './store';
import { loadActivities, mergeActivitiesAndStore } from './activities';

const BASE = process.env.INTERVALS_BASE_URL || 'https://intervals.icu/api/v1';
// Cloudflare vor Intervals.icu weist Anfragen ohne Browser-Kennung teils ab
const UA = 'Mozilla/5.0 (compatible; Laufwerk; +https://github.com/marcgabschneider/Laufwerk)';
const UPLOAD_DAYS = Number(process.env.LAUFWERK_UPLOAD_DAYS || 14);
const CRED = 'intervals.json';
const STATE = 'sync/intervals.json';
const NAME_PREFIX = 'LW · ';
const FIRST_SYNC_FROM = '2010-01-01';

export class IntervalsError extends Error { constructor(msg: string, public status = 400) { super(msg); } }

type Cred = { athleteId: string; key: string; athlete?: string; name?: string; connectedAt?: string };
type State = { sender?: string; lastSync?: string; lastUpload?: string; pace?: boolean; uploaded?: Record<string, { hash: string }> };
const cred = (): Cred | null => { const c = readJson<Cred>(CRED); return c && c.key ? c : null; };
const state = (): State => readJson<State>(STATE, {}) || {};
const saveState = (s: State) => writeJson(STATE, s);
const need = (): Cred => { const c = cred(); if (!c) throw new IntervalsError('Intervals.icu ist nicht verbunden'); return c; };

// ---------------------------------------------------------------- HTTP
// höchstens 10 Anfragen pro Sekunde (Grenze von Intervals.icu je IP); gilt für alle Nutzer dieses Servers
let lastAt = 0, queue: Promise<unknown> = Promise.resolve();
function slot(): Promise<void> {
  const p = queue.then(async () => { const wait = lastAt + 110 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait)); lastAt = Date.now(); });
  queue = p.catch(() => {});
  return p;
}
const scrub = (s: string, key: string) => (key ? s.split(key).join('***') : s);

/** Pausen vor dem 2., 3. und 4. Versuch beim Lesen (ms); Tests setzen sie auf 0 */
export const retry = { waits: [1000, 3000, 8000] };
/** Eine Anfrage an die API; `{id}` im Pfad wird durch die Athleten-ID ersetzt. Lesen wird bei Aussetzern wiederholt, Schreiben nie. */
export async function icu(c: Cred, method: string, rel: string, body?: unknown, timeoutMs = 30_000): Promise<any> {
  for (let n = 0; ; n++) {
    try { return await request(c, method, rel, body, timeoutMs); }
    catch (e: any) {
      if (method !== 'GET' || !e.retryable || n >= retry.waits.length || e.waitMs > 30_000) throw e;
      await new Promise(r => setTimeout(r, Math.max(retry.waits[n], e.waitMs)));
    }
  }
}
class Glitch extends IntervalsError { retryable = true; constructor(msg: string, status = 502, public waitMs = 0) { super(msg, status); } }

async function request(c: Cred, method: string, rel: string, body: unknown, timeoutMs: number): Promise<any> {
  await slot();
  const url = BASE + rel.replace('{id}', encodeURIComponent(c.athleteId));
  let res: Response, text: string;
  try {
    res = await fetch(url, {
      method, signal: AbortSignal.timeout(timeoutMs),
      headers: { authorization: 'Basic ' + Buffer.from('API_KEY:' + c.key).toString('base64'), 'user-agent': UA, accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    text = await res.text(); // the connection can also break here
  } catch (e: any) {
    throw new Glitch(scrub(`Intervals.icu nicht erreichbar (${e?.name === 'TimeoutError' ? 'Zeitüberschreitung' : e?.message || e})`, c.key));
  }
  // Cloudflare vor Intervals.icu weist manchmal mit einer HTML-Seite ab; mit dem Schlüssel hat das nichts zu tun
  if (res.status === 403 && /^\s*</.test(text)) throw new Glitch('Intervals.icu weist die Anfrage gerade ab, bitte später erneut versuchen');
  if (res.status === 401 || res.status === 403) throw new IntervalsError('Intervals.icu lehnt den Zugang ab: Athleten-ID und API-Schlüssel prüfen', 401);
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after')) || 60;
    throw new Glitch(`Intervals.icu begrenzt gerade die Anfragen, bitte in ${wait} s erneut versuchen`, 429, wait * 1000);
  }
  if (res.status >= 500) throw new Glitch(scrub(`Intervals.icu-Fehler ${res.status}: ${text.slice(0, 200)}`, c.key));
  if (!res.ok) throw new IntervalsError(scrub(`Intervals.icu-Fehler ${res.status}: ${text.slice(0, 200)}`, c.key), 502);
  try { return text ? JSON.parse(text) : null; } catch { throw new Glitch('Unerwartete Antwort von Intervals.icu'); }
}

// ---------------------------------------------------------------- verbinden
export async function intervalsConnect(athleteId: unknown, key: unknown) {
  const id = String(athleteId ?? '').trim() || '0', k = String(key ?? '').trim();
  if (!/^(0|i?\d{1,12})$/.test(id)) throw new IntervalsError('Athleten-ID: 0 oder deine ID wie i123456');
  if (!/^[A-Za-z0-9]{10,100}$/.test(k)) throw new IntervalsError('Der API-Schlüssel hat ein unerwartetes Format');
  const a = await icu({ athleteId: id, key: k }, 'GET', '/athlete/{id}'); // prüft den Zugang
  const c: Cred = { athleteId: id, key: k, athlete: String(a?.id || ''), name: String(a?.name || ''), connectedAt: new Date().toISOString() };
  writeJson(CRED, c);
  try { fs.chmodSync(dataPath(CRED), 0o600); } catch { /* Windows: keine Unix-Rechte */ }
  return { athlete: c.athlete, name: c.name };
}
/** Trennen: nur der Schlüssel geht, übernommene Daten bleiben */
export function intervalsDisconnect() { removeFile(CRED); }
export const intervalsConnected = () => !!cred();
export function intervalsLocalStatus() {
  const c = cred(), s = state();
  return { connected: !!c, athlete: c?.athlete || null, name: c?.name || null, lastSync: s.lastSync ?? null, lastUpload: s.lastUpload ?? null, uploaded: Object.keys(s.uploaded || {}).length };
}

// ---------------------------------------------------------------- Aktivitäten
const LIST_FIELDS = 'id,start_date_local,start_date,type,name,distance,moving_time,elapsed_time,average_heartrate,max_heartrate,race';

/** Intervals.icu-Aktivität -> Laufwerk-Aktivität; leere Einträge (z. B. Strava-Platzhalter) -> null */
export function mapIntervalsActivity(a: any): Activity | null {
  const dur = Number(a?.moving_time || a?.elapsed_time || 0);
  if (!a?.start_date_local || !(dur > 0)) return null;
  const start = new Date(a.start_date || a.start_date_local);
  if (isNaN(+start)) return null;
  return {
    date: String(a.start_date_local).slice(0, 10), start: start.toISOString(),
    sport: E.sportOf(a.type), name: a.name || '', distance: Number(a.distance || 0), duration: dur,
    hr: a.average_heartrate ?? null, maxHr: a.max_heartrate ?? null, race: !!a.race, source: 'intervals'
  };
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
/** Zeitfenster von heute rückwärts bis `from`, je höchstens ein Jahr */
export function windows(from: string, today = new Date()): { oldest: string; newest: string }[] {
  const out: { oldest: string; newest: string }[] = [];
  let newest = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + 1));
  const stop = new Date(from + 'T00:00:00Z');
  while (newest > stop) {
    const oldest = new Date(Math.max(+stop, +newest - 365 * 86400_000));
    out.push({ oldest: ymd(oldest), newest: ymd(newest) });
    newest = new Date(+oldest - 86400_000);
  }
  return out;
}

// Our own threshold pace is marked by its last digits. Every Laufwerk of this athlete, on any device, has to recognise it:
// read back as a measured value it would freeze the zones.
const MARK = 0.004242;
const markPace = (v: number) => Math.floor(v * 100) / 100 + MARK;
const ownPace = (v: number) => Math.abs(v - markPace(v)) < 1e-5;

/** Intervals.icu passes pace targets on to the watch only if the athlete has a threshold pace. Fills it in if there is none, never changes one. */
async function ensureThresholdPace(c: Cred, zones: any) {
  const run = ((await icu(c, 'GET', '/athlete/{id}'))?.sportSettings || []).find((s: any) => (s.types || []).includes('Run'));
  if (!run) throw new IntervalsError('keine Lauf-Einstellungen in Intervals.icu gefunden');
  if (!run.threshold_pace) await icu(c, 'PUT', `/athlete/{id}/sport-settings/${encodeURIComponent(run.id)}?recalcHrZones=false`, { threshold_pace: markPace(zones.anchors.lt2) });
}

/** Leistungswerte aus Athletendaten und Wellness; fehlende Werte schätzt Laufwerk selbst */
export async function fetchMetrics(c: Cred) {
  const a = await icu(c, 'GET', '/athlete/{id}');
  const run = (a?.sportSettings || []).find((s: any) => (s.types || []).includes('Run')) || {};
  const m: any = { source: 'intervals', fetchedAt: new Date().toISOString() };
  if (run.lthr) m.ltHr = run.lthr;
  // threshold_pace in m/s; Werte außerhalb 2–7 m/s wären keine Laufschwelle
  if (run.threshold_pace > 2 && run.threshold_pace < 7 && !ownPace(run.threshold_pace)) m.ltSpeed = run.threshold_pace;
  if (run.max_hr) m.maxHr = run.max_hr;
  const today = new Date();
  const well = await icu(c, 'GET', `/athlete/{id}/wellness?oldest=${ymd(new Date(+today - 90 * 86400_000))}&newest=${ymd(today)}`);
  const days = Array.isArray(well) ? well : [];
  const vo2 = days.filter((w: any) => w?.vo2max > 0).pop();
  if (vo2) { m.vo2max = vo2.vo2max; m.vo2maxDate = vo2.id; }
  // Ruhe-HF: niedrigster plausibler Tageswert der letzten 30 Tage. Manche Quellen liefern Tageswerte bis 140,
  // und Intervals.icu übernimmt den letzten davon als Einstellung; das würde Zonen und Tagesform verfälschen.
  const plausible = (v: any) => v >= 30 && v <= 100;
  const rhr = days.filter((w: any) => String(w?.id) >= ymd(new Date(+today - 30 * 86400_000)) && plausible(w?.restingHR)).map((w: any) => w.restingHR);
  if (rhr.length) m.restHr = Math.min(...rhr);
  else if (plausible(a?.icu_resting_hr)) m.restHr = a.icu_resting_hr;
  return m;
}

/**
 * Aktivitäten und Leistungswerte holen, jedes Mal den ganzen Verlauf (ein Aufruf je Jahr, zusammen wenige Sekunden): Uhren liefern
 * alte Läufe oft erst Stunden nach dem Verbinden nach, und in Intervals.icu Korrigiertes soll ankommen.
 * Was vor einem Fehler ankam, wird behalten.
 */
export async function intervalsDownload() {
  const c = need(), got: Activity[] = [], errors: string[] = [];
  let hidden = 0; // Einträge ohne Werte: Strava-Aktivitäten gibt Intervals.icu nicht weiter
  for (const w of windows(FIRST_SYNC_FROM)) {
    try {
      const list = await icu(c, 'GET', `/athlete/{id}/activities?oldest=${w.oldest}&newest=${w.newest}&fields=${LIST_FIELDS}`, undefined, 60_000);
      if (!Array.isArray(list)) throw new IntervalsError('Unerwartete Antwort von Intervals.icu', 502);
      for (const x of list) { const a = mapIntervalsActivity(x); if (a) got.push(a); else hidden++; }
    } catch (e: any) { errors.push(e.message); if (errors.length > 1 || e.status === 401) break; } // ein einzelnes gestörtes Jahr hält die anderen nicht auf
  }
  if (errors.length && !got.length) throw new IntervalsError(errors[0], 502);
  let metricsError: string | null = null;
  try { setDoc('garmin', await fetchMetrics(c)); } // Dokument „garmin“ = Leistungswerte der Uhr (Notiz Leistung.md)
  catch (e: any) { metricsError = e.message; } // letzte Werte bleiben
  const { added, updated } = mergeActivitiesAndStore(got); // nach den Leistungswerten: die Notizen rechnen damit
  if (!errors.length) saveState({ ...state(), lastSync: new Date().toISOString() });
  return { added, updated, total: got.length, hidden, metricsError, syncError: errors[0] ?? null };
}

// ---------------------------------------------------------------- Details einer Aktivität
const LAP_KIND: Record<string, string> = { WORK: 'active', RECOVERY: 'recovery', REST: 'rest', WARMUP: 'warmup', COOLDOWN: 'cooldown' };

/** Streams (Spalten) -> km-Splits und höchstens ~600 gemittelte Punkte, im Format der Detailansicht */
export function splitsAndSeries(st: Record<string, any[]>, cadFactor = 1) {
  const t = st.time || [], n = t.length;
  const col = (k: string) => st[k] || [];
  const dist = col('distance'), spd = col('velocity_smooth'), hrs = col('heartrate'), alts = col('altitude'), cads = col('cadence'), pws = col('watts');
  const splits: any[] = [];
  if (n && dist.some(Boolean)) {
    // Bewegungszeit: Lücken über 10 s zwischen zwei Punkten sind Pausen
    let km = 1, t0 = 0, d0 = 0, hrSum = 0, hrN = 0, moving = 0, prev: number | null = null;
    let alt0: number | null = alts.find((x: any) => x != null) ?? null, last: [number, number, number | null] | null = null;
    for (let i = 0; i < n; i++) {
      const el = t[i], d = dist[i], hr = hrs[i], alt = alts[i] ?? null;
      if (prev != null && el - prev > 0 && el - prev <= 10) moving += el - prev;
      prev = el;
      if (hr) { hrSum += hr; hrN++; }
      if (d != null && d >= km * 1000) {
        splits.push({ km, duration: Math.round((moving - t0) * 10) / 10, distance: d - d0, hr: hrN ? Math.round(hrSum / hrN) : null, elev: alt != null && alt0 != null ? Math.round((alt - alt0) * 10) / 10 : null });
        km++; t0 = moving; d0 = d; hrSum = 0; hrN = 0; alt0 = alt;
      }
      if (d != null) last = [moving, d, alt];
    }
    if (last && last[1] - d0 > 50) splits.push({ km: Math.round(last[1] / 10) / 100, duration: Math.round((last[0] - t0) * 10) / 10, distance: last[1] - d0, hr: hrN ? Math.round(hrSum / hrN) : null, elev: last[2] != null && alt0 != null ? Math.round((last[2] - alt0) * 10) / 10 : null, partial: true });
  }
  const step = Math.max(1, Math.floor(n / 600));
  const series: any[] = [];
  for (let i = 0; i < n; i += step) {
    const j = Math.min(n, i + step);
    const avg = (a: any[], f = 1) => { let s = 0, k = 0; for (let x = i; x < j; x++) if (a[x] != null) { s += a[x]; k++; } return k ? Math.round(s / k * f * 100) / 100 : null; };
    series.push({ t: t[i], d: dist[j - 1] ?? null, speed: avg(spd), hr: avg(hrs), alt: avg(alts), cad: avg(cads, cadFactor), pw: avg(pws) });
  }
  return { splits, series };
}

/**
 * What was really run of a structured workout: finds its fast steps in the recording and returns them, and the parts between, as laps.
 * The laps of the watch are no use for that: Garmin ends one after every km, so 2 km become two reps.
 * Looks for the stretches, in the order of the steps and with their length, that are furthest ahead of the average pace; steps not run stay out.
 * doc = steps as Intervals.icu read them; [] for steady runs, for steps without pace and when nothing fits.
 */
export function workoutLaps(st: Record<string, any[]>, doc: any, cadFactor = 1): { laps: any[]; planned: number; found: number } {
  const none = { laps: [], planned: 0, found: 0 };
  const flat = (l: any): any[] => (Array.isArray(l) ? l : []).flatMap(s => s?.reps ? Array(Math.min(100, s.reps)).fill(flat(s.steps)).flat() : [s]);
  const mid = (s: any) => s?.pace?.units === 'secs/km' && s.pace.start && s.pace.end ? (s.pace.start + s.pace.end) / 2 : NaN;
  const steps = flat(doc?.steps), mids = steps.map(mid).filter(isFinite), lo = Math.min(...mids), hi = Math.max(...mids);
  const n = st.time?.length || 0; if (!(hi - lo >= 25) || n < 2 || !st.distance) return none;
  const fast = steps.filter(s => mid(s) < (lo + hi) / 2 && (s.distance || s.duration)); // timed steps have no distance
  // moving time (gaps over 10 s are pauses, as in splitsAndSeries) and distance at every point
  const m = [0], d = [Number(st.distance[0]) || 0];
  for (let i = 1; i < n; i++) { const g = st.time[i] - st.time[i - 1]; m.push(m[i - 1] + (g > 0 && g <= 10 ? g : 0)); d.push(Math.max(d[i - 1], Number(st.distance[i]) || 0)); }
  const v = (d[n - 1] - d[0]) / (m[n - 1] || 1);
  let best = new Float64Array(n); const from: Int32Array[] = []; // per step and end point: start of its stretch, -1 = ends earlier, -2 = not run
  for (const s of fast) {
    const by = s.distance ? d : m, need = s.distance || s.duration, cur = new Float64Array(n), f = new Int32Array(n);
    for (let i = 0, a = 0; i < n; i++) {
      cur[i] = best[i]; f[i] = -2;
      if (i && cur[i - 1] > cur[i]) { cur[i] = cur[i - 1]; f[i] = -1; }
      while (a < i && by[i] - by[a + 1] >= need) a++;
      const gain = by[i] - by[a] >= need ? best[a] + d[i] - d[a] - v * (m[i] - m[a]) : -1;
      if (gain > cur[i]) { cur[i] = gain; f[i] = a; }
    }
    best = cur; from.push(f);
  }
  const runs: { a: number; b: number; step: any }[] = [];
  for (let k = fast.length - 1, i = n - 1; k >= 0;) {
    const a = from[k][i];
    if (a === -1) i--; else { if (a >= 0) { if ((m[i] - m[a]) / (d[i] - d[a]) * 1000 < (lo + hi) / 2) runs.unshift({ a, b: i, step: fast[k] }); i = a; } k--; } // jogging is no rep
  }
  if (!runs.length) return none;
  const laps: any[] = [];
  const add = (a: number, b: number, intensity: string, step?: any) => {
    const vals = (k: string) => (st[k] || []).slice(a, b + 1).filter(Boolean), avg = (k: string, f = 1) => { const x = vals(k); return x.length ? Math.round(x.reduce((p, c) => p + c, 0) / x.length * f) : null; };
    const duration = m[b] - m[a], distance = Math.round(d[b] - d[a]); if (duration < 10) return;
    laps.push({ index: laps.length, duration, distance, speed: distance / duration, hr: avg('heartrate'), maxHr: vals('heartrate').reduce((p, c) => Math.max(p, c), 0) || null, cadence: avg('cadence', cadFactor), power: avg('watts'), intensity, ...(step ? { target: `${paceStr(step.pace.start)}–${paceStr(step.pace.end)}` } : {}) });
  };
  let at = 0;
  for (const r of runs) { add(at, r.a, at ? 'recovery' : 'warmup'); add(r.a, r.b, 'active', r.step); at = r.b; }
  add(at, n - 1, 'cooldown');
  return { laps, planned: fast.length, found: runs.length };
}

/** Strecke als Linie: pts = [x, y] von 0 bis 1000, null = Lücke; leer ohne GPS (Laufband).
 *  map = Lage auf der Weltkarte (Web-Mercator, 0 bis 1): Ecke x, y und Länge k einer Einheit von pts */
export function trackShape(lat: any[] = [], lng: any[] = []): { pts: ([number, number] | null)[]; map?: { x: number; y: number; k: number } } {
  const step = Math.max(1, Math.floor(lat.length / 400));
  const pts = lat.map((la, i) => [la, lng[i]]).filter((_, i) => i % step === 0 || i === lat.length - 1).map(p => p.every(v => typeof v === 'number' && isFinite(v)) && (p[0] || p[1]) ? p as [number, number] : null);
  const ok = pts.filter(p => p !== null); if (ok.length < 10) return { pts: [] };
  const range = (k: 0 | 1) => { const v = ok.map(p => p[k]); return [Math.min(...v), Math.max(...v)]; };
  const [la0, la1] = range(0), [ln0, ln1] = range(1), f = Math.cos((la0 + la1) / 2 * Math.PI / 180); // Längengrade liegen bei uns enger beieinander
  const size = Math.max(la1 - la0, (ln1 - ln0) * f); if (size < 0.0003) return { pts: [] }; // unter etwa 30 m
  return { pts: pts.map(p => p && [Math.round((p[1] - ln0) * f / size * 1000), Math.round((la1 - p[0]) / size * 1000)]),
    map: { x: (ln0 + 180) / 360, y: (1 - Math.asinh(Math.tan(la1 * Math.PI / 180)) / Math.PI) / 2, k: size / 1000 / f / 360 } };
}

/** Alle Werte, Intervalle, km-Splits und Kurven einer Aktivität; gesucht über die Startzeit (UTC) */
export async function intervalsActivityDetail(startIso: string) {
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z?$/.test(startIso)) throw new IntervalsError('Ungültige Startzeit');
  const c = need();
  const t = +new Date(startIso);
  const list = await icu(c, 'GET', `/athlete/{id}/activities?oldest=${ymd(new Date(t - 86400_000))}&newest=${ymd(new Date(t + 86400_000))}&fields=id,start_date`);
  const hit = (Array.isArray(list) ? list : []).filter((x: any) => x.start_date && Math.abs(+new Date(x.start_date) - t) < 90_000)
    .sort((x: any, y: any) => Math.abs(+new Date(x.start_date) - t) - Math.abs(+new Date(y.start_date) - t))[0];
  if (!hit) throw new IntervalsError('Aktivität bei Intervals.icu nicht gefunden', 404);
  const aid = encodeURIComponent(hit.id);
  const [a, streams] = await Promise.all([icu(c, 'GET', `/activity/${aid}?intervals=true`), icu(c, 'GET', `/activity/${aid}/streams`).catch(() => [])]); // von Hand eingetragene Läufe haben keine Kurven
  const run = /run/i.test(a?.type || '');
  const cadFactor = run ? 2 : 1; // Lauf-Kadenz liefert die Quelle je Bein, angezeigt werden Schritte pro Minute
  const st: Record<string, any[]> = {};
  for (const s of Array.isArray(streams) ? streams : []) if (s?.type && Array.isArray(s.data)) st[s.type] = s.data;
  const gps = (Array.isArray(streams) ? streams : []).find((s: any) => s?.type === 'latlng'); // data = Breite, data2 = Länge
  if (!a?.device_watts) delete st.watts; // ohne Leistungsmesser ist „watts“ nur eine Schätzung von Intervals.icu
  const { splits, series } = splitsAndSeries(st, cadFactor);
  // the workout Intervals.icu has linked with this run
  const event = a?.paired_event_id ? await icu(c, 'GET', `/athlete/{id}/events/${encodeURIComponent(a.paired_event_id)}`).catch(() => null) : null;
  const done = workoutLaps(st, event?.workout_doc, cadFactor);
  const laps = done.found ? done.laps : (a?.icu_intervals || []).map((l: any, i: number) => ({
    index: i, duration: l.moving_time, distance: l.distance, speed: l.average_speed, maxSpeed: l.max_speed, hr: l.average_heartrate, maxHr: l.max_heartrate,
    cadence: l.average_cadence ? l.average_cadence * cadFactor : null, power: l.average_watts, ascent: l.total_elevation_gain, descent: null, intensity: LAP_KIND[l.type] || String(l.type || '').toLowerCase()
  }));
  const summary = {
    name: a?.name, sport: String(a?.type || '').toLowerCase(), start_time_local: a?.start_date_local,
    total_distance_m: a?.distance, total_timer_time_s: a?.moving_time, total_elapsed_time_s: a?.elapsed_time, max_speed_mps: a?.max_speed,
    avg_heart_rate: a?.average_heartrate, max_heart_rate: a?.max_heartrate, total_ascent_m: a?.total_elevation_gain, total_descent_m: a?.total_elevation_loss,
    avg_cadence: a?.average_cadence ? a.average_cadence * cadFactor : undefined, avg_power_w: a?.device_watts ? a?.icu_average_watts : undefined,
    total_calories: a?.calories, avg_temperature_c: a?.average_temp, num_laps: a?.icu_lap_count, device_product: a?.device_name,
    garmin_activity_id: a?.source === 'GARMIN_CONNECT' ? a?.external_id : undefined, intervals_id: a?.id
  };
  const workout = event ? { name: event.name, description: event.description, ...(done.found ? { fastStepsPlanned: done.planned, fastStepsRun: done.found } : {}) } : undefined;
  return { ok: true, summary, workout, laps, lapsLabel: done.found ? 'Intervalle laut Workout' : 'Runden', splits, series, track: trackShape(gps?.data, gps?.data2) };
}

// ---------------------------------------------------------------- Plan -> Workouts
const LABEL: Record<Lang, Record<string, string>> = { de: { warmup: 'Einlaufen', cooldown: 'Auslaufen', recovery: 'Erholung' }, en: { warmup: 'Warm-up', cooldown: 'Cool-down', recovery: 'Recovery' } };
const paceStr = (s: number) => { const v = Math.round(Math.min(1200, Math.max(120, s))); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
const durStr = (s: number) => (Math.round(s) % 60 === 0 ? `${Math.round(s) / 60}m` : `${Math.round(s)}s`);
// „m“ heißt bei Intervals.icu Minuten, Meter schreibt man „mtr“
const distStr = (m: number) => (m >= 1000 && Math.round(m) % 100 === 0 ? `${Math.round(m) / 1000}km` : `${Math.round(m)}mtr`);

function stepLine(s: any, zones: any, rp: number | null, lang: Lang) {
  if (s.dur.type === 'open') throw new Error('„bis Lap-Taste“ wird nicht unterstützt – bitte Zeit oder Strecke angeben');
  const dur = s.dur.type === 'distance' ? distStr(s.dur.value) : durStr(s.dur.value);
  // ohne Zonen (noch keine Aktivitäten) gelten ausdrückliche Paces und Wettkampfpace trotzdem
  const r = !zones && s.target?.type === 'zone' ? null : E.resolveTarget(s.target, zones || { zones: [] }, rp);
  let tgt = '';
  if (r && isFinite(r.fast) && isFinite(r.slow)) {
    let fast = Math.min(r.fast, r.slow), slow = Math.max(r.fast, r.slow);
    if (slow - fast < 10) { const mid = (fast + slow) / 2; fast = mid - 5; slow = mid + 5; } // mindestens ±5 s/km
    tgt = ` ${paceStr(fast)}-${paceStr(slow)}/km Pace`;
  }
  return `- ${LABEL[lang][s.intensity] ? LABEL[lang][s.intensity] + ' ' : ''}${dur}${tgt}`;
}

/** Plan-Tag -> Workout im Textformat von Intervals.icu */
export function dayToIntervals(day: any, zones: any, rp: number | null, lang: Lang = 'de') {
  const lines: string[] = [];
  for (const s of E.parseWorkout(day.dsl)) {
    if (s.kind === 'repeat') lines.push('', `${s.count}x`, ...s.steps.map((x: any) => stepLine(x, zones, rp, lang)), '');
    else lines.push(stepLine(s, zones, rp, lang));
  }
  return { date: day.date, name: NAME_PREFIX + String(day.title || (lang === 'en' ? 'Run' : 'Lauf')), description: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

// marks our workouts in the calendar; moves along with the profile, else every device would send its own copy to the watch
const sender = () => state().sender || currentUser().slice(0, 12);
const externalId = (date: string) => `lw-${sender()}-${date}`;

function planDaysAhead() {
  const planDoc = getDoc('plan');
  const today = E.isoDate(new Date());
  const until = E.isoDate(E.addDays(today, UPLOAD_DAYS - 1));
  const days: any[] = [...(planDoc?.plan?.weeks || []).flatMap((w: any) => w.days), ...(getDoc('einheiten')?.days || [])].filter((d: any) => d.date >= today && d.date <= until && d.dsl);
  return { planDoc, today, until, days };
}

/** Days already sent that may still be deleted. Not today's after the run: Intervals.icu has linked the workout with it (see workoutLaps) */
const removable = (today: string) => { const ran = loadActivities().some(a => a.date === today && a.sport === 'run'); return (d: string) => ran ? d > today : d >= today; };
const sentAhead = (today: string) => Object.keys(state().uploaded || {}).filter(removable(today));

/** Whoever sends last wins: workouts another Laufwerk (PC app, server) has put into the same calendar are removed, else every day is there twice.
 *  Returns how many were removed */
async function takeOver(c: Cred, today: string, until: string) {
  const list = await icu(c, 'GET', `/athlete/{id}/events?oldest=${today}&newest=${until}`);
  const may = removable(today), dayOf = (e: any) => String(e.start_date_local || '').slice(0, 10);
  const ours = (Array.isArray(list) ? list : []).filter((e: any) => e.category === 'WORKOUT' && /^lw-.+-\d{4}-\d{2}-\d{2}$/.test(String(e.external_id || '')));
  const other = ours.filter((e: any) => !e.external_id.startsWith(`lw-${sender()}-`) && may(dayOf(e)));
  if (!other.length) return 0;
  await icu(c, 'PUT', '/athlete/{id}/events/bulk-delete', other.map((e: any) => ({ external_id: e.external_id })));
  // the other one may have removed ours before: what is missing is sent again
  const there = new Set(ours.map((e: any) => e.external_id)), s = state();
  saveState({ ...s, uploaded: Object.fromEntries(Object.entries(s.uploaded || {}).filter(([d]) => !may(d) || there.has(externalId(d)))) });
  return other.length;
}

/** Was ein Senden anlegen, ersetzen oder entfernen würde, ohne Intervals.icu anzufassen */
export function intervalsUploadPreview(lang: Lang = 'de') {
  const { planDoc, today, until, days } = planDaysAhead(); // nichts geplant: gesendete werden entfernt
  const zones = days.length ? E.computeState(loadActivities(), getDoc('profile')?.profile ?? {}, today, getDoc('garmin')).zones : null;
  const rp = planDoc?.plan?.rpPace ?? null;
  const prev = state().uploaded || {};
  const create: any[] = [], errors: any[] = [];
  let unchanged = 0;
  for (const d of days) {
    try {
      const w = dayToIntervals(d, zones, rp, lang);
      const hash = crypto.createHash('sha1').update(JSON.stringify(w)).digest('hex').slice(0, 12);
      if (prev[d.date]?.hash === hash) { unchanged++; continue; }
      create.push({ ...w, hash, title: d.title });
    } catch (e: any) { errors.push({ date: d.date, error: e.message }); }
  }
  const wanted = new Set(days.map(d => d.date));
  // Laufwerk-Workouts für Tage, die nicht mehr im Plan stehen (geänderte Tage ersetzt das Upsert)
  const remove = sentAhead(today).filter(date => !wanted.has(date)).map(date => ({ date }));
  return { today, until, days: create.map(c => ({ date: c.date, title: c.title })), create: create.length, unchanged, remove: remove.length, errors, _zones: zones, _create: create, _remove: remove };
}

export async function intervalsUpload(lang: Lang = 'de') {
  const c = need();
  let p = intervalsUploadPreview(lang), paceError: string | null = null;
  if (!state().pace && p._zones) { // once: what was sent before has no paces on the watch and has to be created anew, an update does not reach Garmin
    try {
      await ensureThresholdPace(c, p._zones);
      const sent = sentAhead(p.today);
      if (sent.length) await icu(c, 'PUT', '/athlete/{id}/events/bulk-delete', sent.map(d => ({ external_id: externalId(d) })));
      saveState({ ...state(), pace: true, uploaded: {} });
      p = intervalsUploadPreview(lang);
    } catch (e: any) { paceError = `Pace-Ziele kommen nicht auf die Uhr: ${e.message}`; }
  }
  if (paceError) p.errors.push({ date: p.today, error: paceError });
  if (!p._create.length && !p._remove.length) return { created: 0, deleted: 0, unchanged: p.unchanged, errors: p.errors };
  let deleted = 0;
  if (p._create.length && (deleted = await takeOver(c, p.today, p.until))) { const errors = p.errors; p = intervalsUploadPreview(lang); p.errors = errors; }
  const s = state(); const up = { ...(s.uploaded || {}) };
  const errors = [...p.errors];
  let created = 0;
  if (p._create.length) {
    const events = p._create.map((w: any) => ({ category: 'WORKOUT', type: 'Run', start_date_local: `${w.date}T00:00:00`, name: w.name, description: w.description, external_id: externalId(w.date) }));
    const res = await icu(c, 'POST', '/athlete/{id}/events/bulk?upsert=true&upsertOnUid=false&updatePlanApplied=false', events, 60_000);
    for (const w of p._create) up[w.date] = { hash: w.hash };
    created = p._create.length;
    for (const e of Array.isArray(res) ? res : []) if (e?.push_errors) errors.push({ date: String(e.start_date_local || '').slice(0, 10), error: String(JSON.stringify(e.push_errors)).slice(0, 200) });
  }
  if (p._remove.length) {
    const r = await icu(c, 'PUT', '/athlete/{id}/events/bulk-delete', p._remove.map((x: any) => ({ external_id: externalId(x.date) })));
    for (const x of p._remove) delete up[x.date];
    deleted += Number(r?.eventsDeleted ?? p._remove.length);
  }
  const today = E.isoDate(new Date());
  for (const d of Object.keys(up)) if (d < today) delete up[d];
  saveState({ ...state(), uploaded: up, lastUpload: new Date().toISOString() });
  return { created, deleted, unchanged: p.unchanged, errors };
}

// ---------------------------------------------------------------- Kalender (für den KI-Coach)
const isDay = (s: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(s));

/** Einträge im Intervals.icu-Kalender zwischen zwei Tagen (höchstens ein Jahr) */
export async function intervalsCalendar(from: unknown, to: unknown) {
  const c = need();
  if (!isDay(from) || !isDay(to) || String(to) < String(from)) throw new IntervalsError('Zeitraum als YYYY-MM-DD angeben, von <= bis');
  if (E.daysBetween(String(from), String(to)) > 366) throw new IntervalsError('Höchstens ein Jahr auf einmal');
  const list = await icu(c, 'GET', `/athlete/{id}/events?oldest=${from}&newest=${to}`);
  const mine = `lw-${sender()}-`;
  return (Array.isArray(list) ? list : []).map((e: any) => ({
    id: e.id, date: String(e.start_date_local || '').slice(0, 10), category: e.category, type: e.type || null, name: e.name || '',
    laufwerk: String(e.external_id || '').startsWith(mine), description: String(e.description || '').slice(0, 300)
  }));
}

/** Löscht Kalendereinträge per ID. Von Laufwerk gesendete Tage werden beim nächsten Senden neu angelegt, solange sie im Plan stehen. */
export async function intervalsDeleteEvents(ids: unknown) {
  const c = need();
  const list = Array.isArray(ids) ? ids.map(Number).filter(n => Number.isInteger(n) && n > 0) : [];
  if (!list.length) throw new IntervalsError('Keine gültigen IDs');
  if (list.length > 100) throw new IntervalsError('Höchstens 100 Einträge auf einmal');
  const deleted: number[] = [], errors: { id: number; error: string }[] = [];
  for (const id of list) {
    try { await icu(c, 'DELETE', `/athlete/{id}/events/${id}`); deleted.push(id); }
    catch (e: any) { errors.push({ id, error: e.message }); if (e.status === 429 || e.status === 401) break; }
  }
  // gelöschte Laufwerk-Tage nicht mehr als „gesendet“ führen, sonst glaubt der Abgleich, sie seien noch dort.
  // shortcut: setzt den ganzen Sendestand zurück (nächstes Senden legt die 14 Tage per Upsert neu an); ein seit dem
  // letzten Senden aus dem Plan gestrichener Tag bleibt dann in Intervals.icu stehen. Genauer: IDs auf Tage abbilden.
  if (deleted.length) saveState({ ...state(), uploaded: {} });
  return { deleted: deleted.length, errors };
}

// ---------------------------------------------------------------- Umzug auf ein anderes Gerät (umzug.ts)
export const sentState = () => ({ sender: sender(), days: Object.keys(state().uploaded || {}) });
/** Takes over what the other device has sent. Days without a hash are sent again or removed with the next upload.
 *  Returns false when workouts sent from here before could not be removed */
export async function adoptSent(from: { sender: string; days: string[] }): Promise<boolean> {
  const own = sentState(), today = E.isoDate(new Date()), c = cred();
  let ok = true, days = [...own.days, ...from.days];
  if (from.sender !== own.sender) {
    days = from.days;
    const left = own.days.filter(d => d >= today);
    if (left.length) ok = !!c && await icu(c, 'PUT', '/athlete/{id}/events/bulk-delete', left.map(d => ({ external_id: externalId(d) }))).then(() => true, () => false);
  }
  saveState({ sender: from.sender, uploaded: Object.fromEntries(days.filter(d => d >= today).map(d => [d, { hash: '' }])) }); // no lastSync: this account may have other activities
  return ok;
}
