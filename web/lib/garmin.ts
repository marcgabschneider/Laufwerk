/*
 * Garmin über die lokale garmin-mcp-Installation (https://github.com/NoaMatout/garmin-mcp).
 *
 * Laufwerk spricht nicht selbst mit Garmin. Es ruft scripts/garmin_bridge.py in der
 * Python-Umgebung von garmin-mcp auf; die nutzt dessen .env, Datenbank und gespeichertes
 * Login-Token. Einstellungen (optional, .env.local):
 *   GARMIN_MCP_DIR  Ordner der garmin-mcp-Installation (Standard ~/garmin-mcp)
 *   UV_BIN          Pfad zu uv (Standard ~/.local/bin/uv, sonst "uv")
 *   GARMIN_UPLOAD_DAYS  wie viele Tage ab heute hochgeladen werden (Standard 14)
 */
import { spawn, ChildProcess } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import E, { Activity } from './engine';
import { getDoc, setDoc, readJson, writeJson, currentUser, vaultPath } from './store';
import { accounts } from './auth';
import { rebuildKnowledge } from './knowledge';
import { loadActivities, mergeAndStore } from './activities';

const HOME = os.homedir();
const MCP_DIR = (process.env.GARMIN_MCP_DIR || path.join(HOME, 'garmin-mcp')).replace(/^~(?=\/|$)/, HOME);
const UV = process.env.UV_BIN || (fs.existsSync(path.join(HOME, '.local/bin/uv')) ? path.join(HOME, '.local/bin/uv') : 'uv');
const BRIDGE = path.join(process.cwd(), 'scripts', 'garmin_bridge.py');
const UPLOAD_DAYS = Number(process.env.GARMIN_UPLOAD_DAYS || 14);
const STATE = 'sync/garmin.json';
const NAME_PREFIX = 'LW · ';

type State = { lastSync?: string; lastUpload?: string; uploaded?: Record<string, { workout_id: number; hash: string }> };
const state = (): State => readJson<State>(STATE, {}) || {};
const saveState = (s: State) => writeJson(STATE, s);

/** The operator keeps the garmin-mcp default setup; every other user gets an own token folder and database (empty credentials: never the operator's) */
const isOperator = () => accounts().find(a => a.id === currentUser())?.role === 'betreiber';
const garminDir = () => vaultPath('.laufwerk', 'garmin');
function garminEnv(): NodeJS.ProcessEnv {
  if (isOperator()) return process.env;
  const d = garminDir();
  return { ...process.env, GARMIN_DATA_DIR: d, GARMIN_DB_PATH: path.join(d, 'garmin.duckdb'), GARMIN_TOKEN_DIR: path.join(d, '.tokens'),
    GARMIN_EMAIL: '', GARMIN_PASSWORD: '', GARMIN_BACKEND: 'cffi', GARMIN_ENABLE_WRITES: 'true' };
}
/** Connected = garmin-mcp is there and (for non-operators) a Garmin login was completed */
export function garminConnected() {
  if (!garminInstalled()) return false;
  if (isOperator()) return true;
  try { return fs.readdirSync(path.join(garminDir(), '.tokens')).length > 0; } catch { return false; }
}

// ---- connect with Garmin credentials (+ optional two-factor code); only the token is kept, never the password
const pending = new Map<string, { p: ChildProcess; waiter: { resolve: (j: any) => void; reject: (e: Error) => void } | null }>();
export function garminConnect(email: string, password: string): Promise<{ mfa?: boolean }> {
  const uid = currentUser();
  pending.get(uid)?.p.kill();
  if (!garminInstalled()) return Promise.reject(new Error(`garmin-mcp nicht gefunden unter ${MCP_DIR}`));
  const p = spawn(UV, ['run', '--quiet', '--directory', MCP_DIR, 'python', BRIDGE, 'login'], { stdio: ['pipe', 'pipe', 'pipe'], env: garminEnv() });
  const l: { p: ChildProcess; waiter: { resolve: (j: any) => void; reject: (e: Error) => void } | null } = { p, waiter: null };
  pending.set(uid, l);
  const timer = setTimeout(() => p.kill('SIGTERM'), 5 * 60_000);
  let buf = '', err = '';
  const done = () => { clearTimeout(timer); if (pending.get(uid) === l) pending.delete(uid); };
  p.stdout.on('data', d => {
    buf += d; const lines = buf.split('\n'); buf = lines.pop() || '';
    for (const line of lines) { let j: any; try { j = JSON.parse(line); } catch { continue; } if (j.mfa !== true) done(); l.waiter?.resolve(j); l.waiter = null; }
  });
  p.stderr.on('data', d => { err += d; });
  p.on('error', e => { done(); l.waiter?.reject(new Error(`uv nicht startbar: ${e.message}`)); });
  p.on('close', () => { done(); l.waiter?.reject(new Error((err.trim().split('\n').pop() || 'Garmin-Anmeldung fehlgeschlagen').slice(0, 300))); l.waiter = null; });
  p.stdin.write(JSON.stringify({ email, password }) + '\n');
  return waitLogin(l);
}
export function garminMfa(code: string): Promise<{ mfa?: boolean }> {
  const l = pending.get(currentUser());
  if (!l) return Promise.reject(new Error('Keine offene Garmin-Anmeldung, bitte neu beginnen'));
  l.p.stdin!.write(code.trim() + '\n');
  return waitLogin(l);
}
function waitLogin(l: { waiter: any }): Promise<{ mfa?: boolean }> {
  return new Promise((resolve, reject) => {
    l.waiter = { reject, resolve: (j: any) => j.mfa ? resolve({ mfa: true }) : j.ok ? resolve({}) : reject(new Error(j.error || 'Garmin-Anmeldung fehlgeschlagen')) };
  });
}

function bridge(cmd: string, input?: unknown, timeoutMs = 360_000): Promise<any> { return bridgeArgs([cmd], timeoutMs, input); }
function bridgeArgs(argv: string[], timeoutMs = 360_000, input?: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(MCP_DIR)) return reject(new Error(`garmin-mcp nicht gefunden unter ${MCP_DIR}`));
    const p = spawn(UV, ['run', '--quiet', '--directory', MCP_DIR, 'python', BRIDGE, ...argv], { stdio: ['pipe', 'pipe', 'pipe'], env: garminEnv() });
    let out = '', err = '';
    const timer = setTimeout(() => { p.kill('SIGTERM'); reject(new Error('Zeitüberschreitung bei Garmin')); }, timeoutMs);
    p.stdout.on('data', d => { out += d; });
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => { clearTimeout(timer); reject(new Error(`uv nicht startbar: ${e.message}`)); });
    p.on('close', () => {
      clearTimeout(timer);
      let j: any;
      try { j = JSON.parse(out); } catch { return reject(new Error((err.trim().split('\n').pop() || 'Keine Antwort von garmin-mcp').slice(0, 300))); }
      if (j.ok === false && !j.created) return reject(new Error(j.error || 'Garmin-Fehler'));
      resolve(j);
    });
    if (input !== undefined) p.stdin.write(JSON.stringify(input));
    p.stdin.end();
  });
}

export const garminInstalled = () => fs.existsSync(path.join(MCP_DIR, 'pyproject.toml'));
export function garminLocalStatus() { const s = state(); return { installed: garminInstalled(), connected: garminConnected(), lastSync: s.lastSync ?? null, lastUpload: s.lastUpload ?? null, uploaded: Object.keys(s.uploaded || {}).length }; }
export const garminStatus = () => bridge('status', undefined, 60_000);

/** garmin-mcp row -> Laufwerk activity */
export function mapGarminActivity(a: any): Activity | null {
  const dur = Number(a.duration || 0);
  if (!a.startLocal || !(dur > 0)) return null;
  const sport = E.sportOf(`${a.sport || ''} ${a.subSport || ''}`);
  return {
    date: String(a.startLocal).slice(0, 10),
    start: a.startUtc ? new Date(a.startUtc).toISOString() : new Date(a.startLocal).toISOString(),
    sport, name: a.name || '', distance: Number(a.distance || 0), duration: dur,
    hr: a.hr ?? null, maxHr: a.maxHr ?? null, race: false, source: 'garmin'
  };
}

/** Pull new activities from Garmin into garmin-mcp's DB, then into Laufwerk */
export async function garminDownload() {
  const sync = await bridge('sync');
  // Garmin's VO₂max, threshold, HR zones and race predictions replace Laufwerk's own estimates
  let metricsError: string | null = null;
  try { const { ok, ...m } = await bridge('metrics', undefined, 120_000); setDoc('garmin', m); }
  catch (e: any) { metricsError = e.message; } // keep the last values
  const j = await bridge('activities', undefined, 120_000);
  const acts = (j.activities || []).map(mapGarminActivity).filter(Boolean) as Activity[];
  const added = acts.length ? mergeAndStore(acts) : 0;
  if (!acts.length) rebuildKnowledge();
  saveState({ ...state(), lastSync: new Date().toISOString() });
  return { added, total: acts.length, via: sync.via, metricsError };
}

// ---------------------------------------------------------------- plan -> Garmin workouts
const KIND: Record<string, string> = { warmup: 'warmup', cooldown: 'cooldown', recovery: 'recovery', active: 'interval' };
const paceStr = (s: number) => { const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

function stepToBlock(s: any, zones: any, rp: number | null) {
  if (s.dur.type === 'open') throw new Error('„bis Lap-Taste“ wird für Garmin nicht unterstützt – bitte Zeit oder Strecke angeben');
  const b: any = { kind: KIND[s.intensity] || 'interval' };
  if (s.dur.type === 'distance') b.distance_m = s.dur.value; else b.duration_s = Math.round(s.dur.value);
  const r = E.resolveTarget(s.target, zones, rp);
  if (r && isFinite(r.fast) && isFinite(r.slow)) {
    const mid = (r.fast + r.slow) / 2;
    b.target_pace = paceStr(Math.min(1200, Math.max(120, mid)));
    b.pace_tolerance_s = Math.max(5, Math.round((r.slow - r.fast) / 2));
    b.alert = false; // Pace sichtbar auf der Uhr, aber kein Dauerpiepen
  }
  return b;
}

export function dayToGarmin(day: any, zones: any, rp: number | null) {
  const steps = E.parseWorkout(day.dsl);
  const blocks = steps.map((s: any) => s.kind === 'repeat'
    ? { repeat: s.count, steps: s.steps.map((x: any) => stepToBlock(x, zones, rp)) }
    : stepToBlock(s, zones, rp));
  return { date: day.date, name: NAME_PREFIX + String(day.title || 'Lauf'), description: day.notes || undefined, blocks };
}

function planDaysAhead() {
  const planDoc = getDoc('plan');
  const today = E.isoDate(new Date());
  const until = E.isoDate(E.addDays(today, UPLOAD_DAYS - 1));
  const days: any[] = planDoc?.plan ? planDoc.plan.weeks.flatMap((w: any) => w.days).filter((d: any) => d.date >= today && d.date <= until && d.dsl) : [];
  return { planDoc, today, until, days };
}

/** What an upload would do, without touching Garmin */
export function garminUploadPreview() {
  const { planDoc, today, until, days } = planDaysAhead();
  if (!planDoc?.plan) return { today, until, days: [], create: 0, unchanged: 0, remove: 0, errors: [] as any[] };
  const zones = E.computeState(loadActivities(), getDoc('profile')?.profile ?? {}, today, getDoc('garmin')).zones;
  const rp = planDoc.plan.rpPace ?? null;
  const prev = state().uploaded || {};
  const create: any[] = [], errors: any[] = [];
  let unchanged = 0;
  for (const d of days) {
    try {
      const g = dayToGarmin(d, zones, rp);
      const hash = crypto.createHash('sha1').update(JSON.stringify(g)).digest('hex').slice(0, 12);
      if (prev[d.date]?.hash === hash) { unchanged++; continue; }
      create.push({ ...g, hash, title: d.title });
    } catch (e: any) { errors.push({ date: d.date, error: e.message }); }
  }
  const wanted = new Set(days.map(d => d.date));
  // Laufwerk-Workouts für Tage, die neu angelegt werden oder nicht mehr im Plan stehen
  const remove = Object.entries(prev).filter(([date]) => date >= today && (create.some(c => c.date === date) || !wanted.has(date))).map(([date, v]) => ({ date, workout_id: v.workout_id }));
  return { today, until, days: create.map(c => ({ date: c.date, title: c.title })), create: create.length, unchanged, remove: remove.length, errors, _create: create, _remove: remove };
}

export async function garminUpload() {
  const p = garminUploadPreview();
  if (!p._create?.length && !p._remove?.length) return { created: 0, deleted: 0, unchanged: p.unchanged, errors: p.errors };
  const r = await bridge('upload', { create: p._create.map(({ title, ...c }: any) => c), delete: p._remove.map((x: any) => x.workout_id) });
  const s = state(); const up = { ...(s.uploaded || {}) };
  for (const x of p._remove) if ((r.deleted || []).map(Number).includes(Number(x.workout_id))) delete up[x.date];
  // a workout Garmin already deleted (e.g. by hand) also no longer belongs to us
  for (const x of r.deleteErrors || []) { const e = p._remove.find((y: any) => Number(y.workout_id) === Number(x.workout_id)); if (e && /404|not found/i.test(x.error)) delete up[e.date]; }
  for (const c of r.created || []) up[c.date] = { workout_id: c.workout_id, hash: c.hash };
  // drop bookkeeping for past days
  const today = E.isoDate(new Date());
  for (const d of Object.keys(up)) if (d < today) delete up[d];
  saveState({ ...s, uploaded: up, lastUpload: new Date().toISOString() });
  return { created: (r.created || []).length, deleted: (r.deleted || []).length, unchanged: p.unchanged, errors: [...p.errors, ...(r.errors || [])] };
}

/** Full detail of one activity (summary, laps, km splits, streams) from garmin-mcp */
export async function garminActivityDetail(startIso: string) {
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z?$/.test(startIso)) throw new Error('Ungültige Startzeit');
  return bridgeArgs(['detail', startIso], 60_000);
}
