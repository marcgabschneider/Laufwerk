// Builds the single-page UI served at "/" from ../frontend and ../engine,
// plus a small shim that connects the UI to this server's /api routes.
import fs from 'fs';
import { fileURLToPath } from 'url';
const root = fileURLToPath(new URL('../', import.meta.url));
const art = root + '../frontend/';
const html = fs.readFileSync(art + 'app.html', 'utf8');
const engine = fs.readFileSync(root + '../engine/runengine.js', 'utf8');
const app = fs.readFileSync(art + 'app.js', 'utf8');
const shim = fs.readFileSync(root + 'lib/claude-shim.js', 'utf8');
const body = html.replace('/*ENGINE*/', () => engine).replace('/*APP*/', () => app)
  .replace('<script>', () => `<script>${shim}</script>\n<script>`);
const page = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#15201C"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon.png"><style>:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}[hidden]{display:none!important}img{max-width:100%}</style></head><body>${body}</body></html>`;
fs.mkdirSync(root + 'lib/ui', { recursive: true });
fs.writeFileSync(root + 'lib/ui/index.html', page);
fs.copyFileSync(root + '../engine/runengine.js', root + 'lib/runengine.js');
console.log('UI gebaut:', page.length, 'Bytes');
