// Builds the single-page UI served at "/" from ../frontend and ../engine,
// plus a small shim that connects the UI to this server's /api routes; once in German, once in English.
import fs from 'fs';
import { fileURLToPath } from 'url';
import { translator } from './translate.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const art = root + '../frontend/', read = f => fs.readFileSync(f, 'utf8');
const html = read(art + 'app.html'), engine = read(root + '../engine/runengine.js'), app = read(art + 'app.js'), game = read(art + 'spiel.js'), shim = read(root + 'lib/claude-shim.js'), volumes = read(root + 'prompts/umfang.md');
const page = (lang, extra, t) => {
  const body = t.text(html).replace('/*ENGINE*/', () => t.script(engine)).replace('/*SPIEL*/', () => t.script(game)).replace('/*APP*/', () => t.script(app)).replace('<script>', () => `<script>${extra}window.UMFANG=${JSON.stringify(volumes)};${t.script(shim)}</script>\n<script>`);
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#15201C"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon.png"><style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}[hidden]{display:none!important}img{max-width:100%}</style></head><body>${body}</body></html>`;
};
const same = { text: s => s, script: s => s }, en = translator(JSON.parse(read(art + 'en.json')));
fs.mkdirSync(root + 'lib/ui', { recursive: true });
fs.writeFileSync(root + 'lib/ui/index.html', page('de', '', same));
// messages of the server and of the desktop app arrive in German: messages.js translates them in the page
fs.writeFileSync(root + 'lib/ui/index.en.html', page('en', read(art + 'messages.js').replace('/*MESSAGES*/', () => JSON.stringify(JSON.parse(read(art + 'en-messages.json')))), en));
fs.copyFileSync(root + '../engine/runengine.js', root + 'lib/runengine.js');
if (en.missing.size) console.warn(`Ohne englische Fassung (frontend/en.json):\n${[...en.missing].join('\n')}`);
console.log('UI gebaut: Deutsch und Englisch');
