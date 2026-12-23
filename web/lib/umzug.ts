/*
 * Umzug: das ganze Laufwerk eines Nutzers als eine Datei, in jede Richtung zwischen zwei Geräten.
 * Enthält alle Notizen (Profil, Plan, Einheiten, Aktivitäten, Check-ins, Chats, Rückblicke), nie Zugangsdaten.
 */
import fs from 'fs';
import path from 'path';
import { gunzipSync, gzipSync } from 'zlib';
import { dataPath, vaultPath } from './store';
import { walkVault } from './vault';
import { adoptSent, sentState } from './intervals';
import { rebuildKnowledge } from './knowledge';

type Moved = { format: 'laufwerk-umzug'; version: 1; files: Record<string, string>; sent: { sender: string; days: string[] } };

export function exportAll(): Buffer {
  const files = Object.fromEntries(walkVault().map(f => [path.relative(vaultPath(), f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')]));
  return gzipSync(JSON.stringify({ format: 'laufwerk-umzug', version: 1, files, sent: sentState() } satisfies Moved));
}

// a file from outside: only notes, only inside the own folder, only names that every system accepts
const safe = (rel: string) => rel.length < 300 && rel.endsWith('.md') && rel.split('/').every(s => !!s && !s.startsWith('.') && !/[\\:*?"<>|\x00-\x1f]/.test(s) && !/[. ]$/.test(s));
function read(data: Uint8Array): Moved {
  let m: any;
  try { m = JSON.parse(gunzipSync(data, { maxOutputLength: 200 * 2 ** 20 }).toString('utf8')); } catch { /* below */ }
  if (m?.format !== 'laufwerk-umzug') throw new Error('Das ist keine Umzugsdatei von Laufwerk, oder sie ist beschädigt');
  if (m.version !== 1) throw new Error('Die Datei stammt aus einer neueren Version, bitte hier erst Laufwerk aktualisieren');
  const files = Object.entries(m.files || {});
  if (!files.length || files.length > 50_000 || !files.every(([k, v]) => safe(k) && typeof v === 'string')) throw new Error('Die Umzugsdatei enthält unerwartete Einträge');
  if (!/^[\w-]{1,12}$/.test(m.sent?.sender) || !Array.isArray(m.sent.days) || !m.sent.days.every((d: any) => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new Error('Die Umzugsdatei ist unvollständig');
  return m;
}

/** Replaces everything; the former state stays in .laufwerk/sicherung-umzug until the next import */
export async function importAll(data: Uint8Array): Promise<{ files: number; oldWorkoutsLeft: boolean }> {
  const m = read(data), staged = dataPath('umzug-neu'), backup = dataPath('sicherung-umzug');
  for (const d of [staged, backup]) fs.rmSync(d, { recursive: true, force: true });
  for (const [rel, text] of Object.entries(m.files)) { const f = path.join(staged, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
  fs.mkdirSync(backup, { recursive: true });
  const moved: [string, string][] = [], move = (a: string, b: string) => { fs.renameSync(a, b); moved.push([a, b]); };
  try {
    for (const n of fs.readdirSync(vaultPath())) if (!n.startsWith('.')) move(vaultPath(n), path.join(backup, n));
    for (const n of fs.readdirSync(staged)) move(path.join(staged, n), vaultPath(n));
  } catch (e: any) {
    for (const [a, b] of moved.reverse()) fs.renameSync(b, a); // all or nothing
    throw new Error('Übernehmen nicht möglich, es bleibt alles wie vorher: ' + e.message);
  }
  fs.rmSync(staged, { recursive: true, force: true });
  const ok = await adoptSent(m.sent);
  rebuildKnowledge();
  return { files: Object.keys(m.files).length, oldWorkoutsLeft: !ok };
}
