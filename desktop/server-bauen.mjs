// Builds the Laufwerk server as a folder that runs without node_modules of the project: desktop/server/
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '../web'), out = path.join(here, 'server');
execSync('npm run build', { cwd: web, stdio: 'inherit', env: { ...process.env, LAUFWERK_DESKTOP: '1' } });
const from = path.join(web, '.next-desktop/standalone');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(from, out, { recursive: true, dereference: true });
fs.cpSync(path.join(web, '.next-desktop/static'), path.join(out, '.next-desktop/static'), { recursive: true });
fs.cpSync(path.join(web, 'public'), path.join(out, 'public'), { recursive: true });
fs.copyFileSync(path.join(web, '.env.example'), path.join(out, 'vorlage.env'));
// image optimisation: unused, and its native code would tie the folder to one processor type
for (const d of ['sharp', '@img']) fs.rmSync(path.join(out, 'node_modules', d), { recursive: true, force: true });
// the folder is passed on to other people: never with personal data or keys
const bad = fs.readdirSync(out).filter(f => f === 'data' || f.startsWith('.env'));
if (bad.length || !fs.existsSync(path.join(out, 'server.js'))) { fs.rmSync(out, { recursive: true, force: true }); throw new Error('Server-Ordner unbrauchbar: ' + (bad.join(', ') || 'server.js fehlt')); }
console.log('Server gebaut:', out);
