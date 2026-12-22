/*
 * Ein Nutzer, keine Anmeldung: Laufwerk läuft nur auf dem eigenen Rechner (proxy.ts lehnt alles andere ab).
 */
import fs from 'fs';
import path from 'path';
import { DATA_DIR, runAs } from './store';
import { migrateLegacy } from './migrate';

/** Folder of the user under users/: from the first account if Laufwerk was used with accounts before, otherwise "local" */
export function owner(): string {
  const file = path.join(DATA_DIR, 'konten.json');
  // an unreadable file throws: falling back to "local" would show an empty Laufwerk
  const first = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))[0] : null;
  if (first) return first.id;
  migrateLegacy();
  return 'local';
}

/** Runs a route handler in the context of the user */
export const withUser = <A extends any[]>(handler: (...args: A) => Promise<Response> | Response) => (...args: A) => runAs(owner(), () => handler(...args));
