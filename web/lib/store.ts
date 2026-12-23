/*
 * Dateispeicher. Datenordner (Standard: web/data, änderbar mit LAUFWERK_DATA_DIR):
 *
 *   data/
 *     users/<id>/            Vault des Nutzers (users/local/, mit Daten aus der Zeit der Konten users/<id>/, siehe user.ts und vault.ts)
 *     users/<id>/.laufwerk/  interne Dateien: Intervals.icu-Schlüssel und Sync-Status, Importe, KI-Logs, Embeddings
 *     shared/                Vorlagen-Cache, Prompt-Anpassungen
 *
 * Jeder Zugriff läuft im Kontext eines Nutzers (runAs / withUser in user.ts); ohne Kontext wird geworfen,
 * damit nie ein falscher Vault benutzt wird.
 */
import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'async_hooks';
import { getVaultDoc, setVaultDoc, deleteVaultDoc, activityYearsInVault } from './vault';

export const DATA_DIR = path.resolve(process.cwd(), process.env.LAUFWERK_DATA_DIR || 'data');
const ctx = new AsyncLocalStorage<{ uid: string }>();
export const runAs = <T>(uid: string, fn: () => T): T => ctx.run({ uid }, fn);
export function currentUser(): string {
  const c = ctx.getStore();
  if (!c) throw new Error('Kein Nutzerkontext');
  return c.uid;
}
/** Note files of the current user's vault */
export const vaultPath = (...p: string[]) => path.join(DATA_DIR, 'users', currentUser(), ...p);
/** Internal files of the current user (hidden from Obsidian) */
export const dataPath = (...p: string[]) => vaultPath('.laufwerk', ...p);
/** Files shared by all users */
export const sharedPath = (...p: string[]) => path.join(DATA_DIR, 'shared', ...p);

function ensureDir(p: string) { fs.mkdirSync(p, { recursive: true }); }
const abs = (rel: string) => path.isAbsolute(rel) ? rel : dataPath(rel);

/** rel: internal file of the current user, or an absolute path (e.g. sharedPath) */
export function readJson<T = any>(rel: string, fallback: T | null = null): T | null {
  const file = abs(rel); // outside the try: a missing user context must throw
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
export function writeJson(rel: string, data: unknown) { writeAtomic(abs(rel), JSON.stringify(data, null, 2)); }
export function writeAtomic(file: string, text: string) {
  ensureDir(path.dirname(file));
  const tmp = file + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file); // atomic replace
}
export function removeFile(rel: string) { const file = abs(rel); try { fs.unlinkSync(file); } catch { /* not there */ } }
export function writeText(rel: string, text: string) { writeAtomic(abs(rel), text); }

// ---- documents as the UI names them (see frontend/app.js save/loadStored); stored as notes, see vault.ts
export const DOC_NAMES = /^(profile|plan|einheiten|kraft|checkins|chat|garmin|vorlage|rueckblicke|rueckblick-\d{4}-\d{2}-\d{2}|acts-index|acts-\d{4})$/;
export const activityYears = () => activityYearsInVault();
export const getDoc = (name: string): any | null => getVaultDoc(name);
export const setDoc = (name: string, data: any) => setVaultDoc(name, data);
export const deleteDoc = (name: string) => deleteVaultDoc(name);
