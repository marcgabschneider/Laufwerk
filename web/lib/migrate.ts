/*
 * Einmalige Übernahme der Altdaten (JSON direkt im Datenordner) in den Vault users/local/.
 * Schreiben, zurücklesen, vergleichen; nur wenn alles gleich ist, wandern die Altdateien nach sicherung-<Datum>/.
 */
import fs from 'fs';
import path from 'path';
import { isDeepStrictEqual } from 'util';
import { DATA_DIR, runAs, getDoc, setDoc, vaultPath, sharedPath } from './store';
import { rebuildKnowledge } from './knowledge';
import E from './engine';

const DOCS: Record<string, string> = { profile: 'profile.json', plan: 'plan.json', checkins: 'checkins.json', chat: 'chat.json', vorlage: 'vorlage.json', garmin: 'garmin-metrics.json' };
const INTERNAL = ['sync', 'imports', 'logs']; // → users/local/.laufwerk/
const SHARED = ['vorlagen-cache', 'prompts']; // → shared/
const DROP = ['knowledge', 'index']; // regenerated
const LEGACY = [...Object.values(DOCS), 'activities', ...INTERNAL, ...SHARED, ...DROP];

let done = false;
export let migrationError: string | null = null;

export function migrateLegacy(root = DATA_DIR) {
  if (done) return;
  done = true;
  const present = LEGACY.filter(n => fs.existsSync(path.join(root, n)));
  if (!present.length) return;
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  runAs('local', () => {
    const expect: Record<string, any> = {};
    for (const [name, file] of Object.entries(DOCS)) if (present.includes(file)) expect[name] = read(file);
    if (present.includes('activities'))
      for (const f of fs.readdirSync(path.join(root, 'activities')).filter(f => /^\d{4}\.json$/.test(f)))
        expect['acts-' + f.slice(0, 4)] = { rows: read(path.join('activities', f)).map(E.packAct) };
    for (const [name, data] of Object.entries(expect)) setDoc(name, data);
    const copy = (from: string, to: string) => fs.cpSync(path.join(root, from), to, { recursive: true, force: false, errorOnExist: false });
    for (const d of INTERNAL) if (present.includes(d)) copy(d, vaultPath('.laufwerk', d));
    for (const d of SHARED) if (present.includes(d)) copy(d, sharedPath(d));

    const sameRows = (a: any, b: any) => isDeepStrictEqual(new Set(a.rows.map((r: any) => JSON.stringify(r))), new Set(b.rows.map((r: any) => JSON.stringify(r))));
    const bad = Object.entries(expect).filter(([name, want0]) => {
      let want = want0;
      let got = getDoc(name);
      if (name === 'garmin' && got) { const { vo2max_verlauf, ...g } = got; got = g; }
      if (name === 'chat' && got) { const byId = (d: any) => ({ ...d, chats: [...d.chats].sort((x: any, y: any) => x.id < y.id ? -1 : 1) }); got = byId(got); want = byId(want); } // order is not kept, the UI sorts by date
      return name.startsWith('acts-') ? !got || !sameRows(got, want) : !isDeepStrictEqual(got, want);
    }).map(([n]) => n);
    if (bad.length) {
      migrationError = `Übernahme der Altdaten abgebrochen, Abweichung bei: ${bad.join(', ')}. Die Altdateien liegen unverändert in ${root}.`;
      console.error('[laufwerk] ' + migrationError);
      return;
    }
    rebuildKnowledge();
    const backup = path.join(root, `sicherung-${E.isoDate(new Date())}`);
    fs.mkdirSync(backup, { recursive: true });
    for (const n of present) fs.renameSync(path.join(root, n), path.join(backup, n));
    console.log(`[laufwerk] Altdaten in den Vault übernommen, Sicherung: ${backup}`);
  });
}
