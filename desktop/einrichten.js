// Finds, installs and signs in the command line tools behind a Claude or ChatGPT subscription.
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const WIN = process.platform === 'win32';

const TOOLS = {
  'claude-cli': { name: 'Claude Code', label: 'Claude-Abo', bin: 'claude', own: 'CLAUDE_BIN', model: 'sonnet', site: 'claude.ai', installer: 'https://claude.ai/install', login: ['auth', 'login'], status: ['auth', 'status'] },
  'codex-cli': { name: 'Codex', label: 'ChatGPT-Abo', bin: 'codex', own: 'CODEX_BIN', model: '', site: 'chatgpt.com', installer: 'https://chatgpt.com/codex/install', login: ['login'], status: ['login', 'status'] }
};

/** Apps started from the Finder do not know the PATH of the terminal, where claude and codex are installed */
let PATHS;
function searchPath(fresh) {
  if (PATHS && !fresh) return PATHS;
  let fromShell = '';
  if (!WIN) {
    try { fromShell = (execFileSync(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "<<%s>>" "$PATH"'], { timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/<<(.*)>>/) || [])[1] || ''; } catch { /* fixed folders below */ }
  }
  const usual = WIN ? [path.join(process.env.LOCALAPPDATA || '', 'Programs/OpenAI/Codex/bin')] : ['/opt/homebrew/bin', '/usr/local/bin'];
  // Windows' own tar first: the Codex installer needs it, the one from Git fails on C:\ paths
  const first = WIN ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')] : [];
  return PATHS = [...first, ...fromShell.split(path.delimiter), ...(process.env.PATH || '').split(path.delimiter), path.join(os.homedir(), '.local/bin'), ...usual].filter((d, i, a) => d && a.indexOf(d) === i).join(path.delimiter);
}
/** Path of the tool: the one from the settings, otherwise the first on the search path */
function toolPath(style, own) {
  if (own && fs.existsSync(own)) return own;
  return searchPath().split(path.delimiter).map(d => path.join(d, TOOLS[style].bin + (WIN ? '.exe' : ''))).find(f => fs.existsSync(f)) || '';
}

/** Runs a program without a window; resolves with { code, out } */
function run(bin, args, { onText, signal, timeout } = {}) {
  return new Promise((resolve, reject) => {
    const js = /\.js$/.test(bin); // scripts run with the Node inside Electron
    const p = spawn(js ? process.execPath : bin, [...(js ? [bin] : []), ...args], { cwd: os.homedir(), windowsHide: true, signal, timeout, env: { ...process.env, PATH: searchPath(), CODEX_NON_INTERACTIVE: '1', ...(js ? { ELECTRON_RUN_AS_NODE: '1' } : {}) } });
    let out = ''; const add = d => { out += String(d).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''); if (onText) onText(out); };
    p.stdout.on('data', add); p.stderr.on('data', add);
    p.on('error', reject); p.on('close', code => resolve({ code, out })); // stdin stays open: the sign-in would end on a closed one
  });
}
async function ready(style, own) {
  const bin = toolPath(style, own); if (!bin) return false;
  const { code, out } = await run(bin, TOOLS[style].status, { timeout: 20000 }).catch(() => ({ code: 1, out: '' }));
  return code === 0 && !/"loggedIn":\s*false/.test(out);
}
const manual = style => { const t = TOOLS[style]; return [WIN ? `irm ${t.installer}.ps1 | iex` : `curl -fsSL ${t.installer}.sh | bash`, `${t.bin} ${t.login.join(' ')}`]; };
async function install(style, signal) {
  const cmd = manual(style)[0];
  const { code, out } = WIN ? await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd], { signal }) : await run('/bin/bash', ['-c', 'set -o pipefail; ' + cmd], { signal });
  searchPath(true);
  if (code !== 0 || !toolPath(style)) throw new Error(`${TOOLS[style].name} ließ sich nicht installieren.\n\n${out.trim().slice(-400)}`);
}
/** Opens the sign-in page in the browser and waits; onUrl gets the address in case no browser opens */
async function login(style, own, onUrl, signal) {
  const { code, out } = await run(toolPath(style, own), TOOLS[style].login, { signal, onText: t => { const u = t.match(/https:\/\/[^\s"'<>]+(?=\s)/); if (u) onUrl(u[0]); } });
  if (code !== 0 || !await ready(style, own)) throw new Error(`Die Anmeldung bei ${TOOLS[style].name} hat nicht geklappt.\n\n${out.trim().slice(-400)}`);
}
module.exports = { TOOLS, searchPath, toolPath, ready, install, login, manual };
