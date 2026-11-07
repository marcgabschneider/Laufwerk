/*
 * Lokaler Dateispeicher. Alles liegt lesbar im Datenordner (Standard: web/data,
 * änderbar mit LAUFWERK_DATA_DIR):
 *
 *   data/
 *     profile.json          Profil, Bestleistungen, Historie-Einträge
 *     plan.json             aktueller Trainingsplan
 *     checkins.json         Check-ins
 *     chat.json             Coach-Verlauf
 *     activities/2026.json  Aktivitäten je Jahr (lesbare Objekte)
 *     imports/              Original-Importdateien (CSV/FIT/GPX)
 *     knowledge/            Markdown-Wissensbasis für die KI (automatisch erzeugt)
 *     index/                Embedding-Cache
 *     sync/                 Abgleich-Status (Garmin)
 */
import fs from 'fs';
import path from 'path';
import { ACT_FIELDS, packAct, unpackAct } from './engine';

export const DATA_DIR = path.resolve(process.cwd(), process.env.LAUFWERK_DATA_DIR || 'data');
export const dataPath = (...p: string[]) => path.join(DATA_DIR, ...p);

function ensureDir(p: string) { fs.mkdirSync(p, { recursive: true }); }

export function readJson<T = any>(rel: string, fallback: T | null = null): T | null {
  try { return JSON.parse(fs.readFileSync(dataPath(rel), 'utf8')); } catch { return fallback; }
}
export function writeJson(rel: string, data: unknown) {
  const file = dataPath(rel);
  ensureDir(path.dirname(file));
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file); // atomic replace
}
export function removeFile(rel: string) { try { fs.unlinkSync(dataPath(rel)); } catch { /* not there */ } }
export function writeText(rel: string, text: string) { const f = dataPath(rel); ensureDir(path.dirname(f)); fs.writeFileSync(f, text); }

// ---- documents as the UI names them (see frontend/app.js save/loadStored)
const SIMPLE: Record<string, string> = { profile: 'profile.json', plan: 'plan.json', checkins: 'checkins.json', chat: 'chat.json' };
export const DOC_NAMES = /^(profile|plan|checkins|chat|acts-index|acts-\d{4})$/;

export function activityYears(): string[] {
  try { return fs.readdirSync(dataPath('activities')).filter(f => /^\d{4}\.json$/.test(f)).map(f => f.slice(0, 4)).sort(); } catch { return []; }
}

export function getDoc(name: string): any | null {
  if (SIMPLE[name]) return readJson(SIMPLE[name]);
  if (name === 'acts-index') return { years: activityYears() };
  const m = /^acts-(\d{4})$/.exec(name);
  if (m) { const list = readJson<any[]>(`activities/${m[1]}.json`); return list ? { rows: list.map(packAct) } : null; }
  return null;
}
export function setDoc(name: string, data: any) {
  if (SIMPLE[name]) return writeJson(SIMPLE[name], data);
  if (name === 'acts-index') return; // derived from the folder
  const m = /^acts-(\d{4})$/.exec(name);
  if (m) return writeJson(`activities/${m[1]}.json`, (data.rows || []).map(unpackAct));
}
export function deleteDoc(name: string) {
  if (SIMPLE[name]) return removeFile(SIMPLE[name]);
  const m = /^acts-(\d{4})$/.exec(name);
  if (m) removeFile(`activities/${m[1]}.json`);
}

// ---- secrets (local only, file mode 600)
export function getSecret(key: string): string | null { return (readJson<any>('.secrets.json', {}) || {})[key] ?? (process.env[key.toUpperCase()] || null); }
export function setSecret(key: string, value: string | null) {
  const s = readJson<any>('.secrets.json', {}) || {};
  if (value == null) delete s[key]; else s[key] = value;
  writeJson('.secrets.json', s);
  try { fs.chmodSync(dataPath('.secrets.json'), 0o600); } catch { /* windows */ }
}

export { ACT_FIELDS };
