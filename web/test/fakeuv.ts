import fs from 'fs';
import os from 'os';
import path from 'path';

// Fake "uv": acts like the bridge login command (asks for a 2FA code, then reports the env it got)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-uv-'));
fs.writeFileSync(path.join(dir, 'pyproject.toml'), '');
const uv = path.join(dir, 'uv');
fs.writeFileSync(uv, `#!/usr/bin/env node
const rl = require('readline').createInterface({ input: process.stdin });
const lines = []; rl.on('line', l => { lines.push(l); if (lines.length === 1) {
  const c = JSON.parse(l);
  if (c.password === 'falsch') { console.log(JSON.stringify({ ok: false, error: 'Login fehlgeschlagen' })); process.exit(1); }
  console.log(JSON.stringify({ mfa: true })); }
  else if (lines[1] === '123456') { require('fs').mkdirSync(process.env.GARMIN_TOKEN_DIR, { recursive: true }); require('fs').writeFileSync(process.env.GARMIN_TOKEN_DIR + '/t', '1');
    console.log(JSON.stringify({ ok: true, profile: 'x', email: process.env.GARMIN_EMAIL, tokens: process.env.GARMIN_TOKEN_DIR })); process.exit(0); }
  else { console.log(JSON.stringify({ ok: false, error: 'Code falsch' })); process.exit(1); } });
`, { mode: 0o755 });
process.env.UV_BIN = uv;
process.env.GARMIN_MCP_DIR = dir;
