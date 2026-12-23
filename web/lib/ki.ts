/*
 * KI auswählen: findet, installiert und meldet die offiziellen Kommandozeilen hinter ChatGPT, Claude und Gemini an.
 * Die Auswahl steht in shared/ki.json und geht vor LLM_API_STYLE aus der .env (dort weiter möglich: API-Schlüssel, lokale Modelle).
 */
import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { readJson, sharedPath, writeJson } from './store';
const WIN = process.platform === 'win32';

export const TOOLS = {
  'codex-cli': { ki: 'ChatGPT', name: 'Codex', bin: 'codex', own: 'CODEX_BIN', installer: 'https://chatgpt.com/codex/install', login: ['login'], status: ['login', 'status'] },
  'claude-cli': { ki: 'Claude', name: 'Claude Code', bin: 'claude', own: 'CLAUDE_BIN', installer: 'https://claude.ai/install', login: ['auth', 'login'], status: ['auth', 'status'] },
  'gemini-cli': { ki: 'Gemini', name: 'Antigravity CLI', bin: 'agy', own: 'AGY_BIN', installer: 'https://antigravity.google/cli/install', login: ['login'], status: ['login', '--status'] }
};
export type Style = keyof typeof TOOLS;
export const isStyle = (s: unknown): s is Style => typeof s === 'string' && Object.hasOwn(TOOLS, s);

/** Chosen in the app: a style, 'keine' = use Laufwerk without AI, null = nothing chosen yet */
export const chosenAi = (): string | null => choice()?.style ?? null;
/** Without model and effort the default of the tool */
export type Choice = { style: string; model?: string; effort?: string };
export const choice = (): Choice | null => readJson<Choice>(sharedPath('ki.json'));

// ---------------------------------------------------------------- programs
/** Apps started from the Finder do not know the PATH of the terminal, where the tools are installed */
let PATHS: string | undefined;
export function searchPath(fresh = false): string {
  if (PATHS && !fresh) return PATHS;
  let fromShell = '';
  if (!WIN) {
    try { fromShell = (execFileSync(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "<<%s>>" "$PATH"'], { timeout: 5000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/<<(.*)>>/) || [])[1] || ''; } catch { /* fixed folders below */ }
  }
  const local = process.env.LOCALAPPDATA || '';
  const usual = WIN ? [path.join(local, 'Programs/OpenAI/Codex/bin'), path.join(local, 'agy/bin')] : ['/opt/homebrew/bin', '/usr/local/bin'];
  // Windows' own tar first: the Codex installer needs it, the one from Git fails on C:\ paths
  const first = WIN ? [path.join(process.env.SystemRoot || 'C:\\Windows', 'System32')] : [];
  return PATHS = [...first, ...fromShell.split(path.delimiter), ...(process.env.PATH || '').split(path.delimiter), path.join(os.homedir(), '.local/bin'), ...usual].filter((d, i, a) => d && a.indexOf(d) === i).join(path.delimiter);
}
/** Path of the tool: the one from the .env, otherwise the first on the search path; npm on Windows only installs a .cmd for Codex, there the script behind it is used */
export function toolPath(style: Style): string {
  const t = TOOLS[style], own = process.env[t.own];
  if (own && fs.existsSync(own)) return own;
  const names = !WIN ? [t.bin] : style === 'codex-cli' ? ['codex.exe', 'node_modules/@openai/codex/bin/codex.js'] : [t.bin + '.exe'];
  for (const d of searchPath().split(path.delimiter)) for (const n of names) { const f = path.join(d, n); if (fs.existsSync(f)) return f; }
  return '';
}
/** How to start a tool: scripts (.js) run with the Node of this server, in the desktop app that is Electron */
export function command(bin: string, args: string[]) {
  const js = /\.m?js$/.test(bin), env: NodeJS.ProcessEnv = { ...process.env, PATH: searchPath() };
  if (WIN) for (const k of Object.keys(env)) if (k !== 'PATH' && k.toUpperCase() === 'PATH') delete env[k]; // Windows calls it "Path"
  if (!js) delete env.ELECTRON_RUN_AS_NODE; // else a browser or editor opened by the tool would inherit it
  return { bin: js ? process.execPath : bin, args: js ? [bin, ...args] : args, env };
}

function run(bin: string, args: string[], o: { onText?: (all: string) => void; signal?: AbortSignal; timeout?: number; env?: Record<string, string> } = {}): Promise<{ code: number | null; out: string; stdout: string }> {
  return new Promise((resolve, reject) => {
    const c = command(bin, args);
    const p = spawn(c.bin, c.args, { cwd: os.homedir(), windowsHide: true, signal: o.signal, timeout: o.timeout, env: { ...c.env, ...o.env } });
    let out = ''; const add = (d: Buffer) => { out += String(d).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''); o.onText?.(out); };
    let stdout = ''; p.stdout.on('data', d => { stdout += d; add(d); }); p.stderr.on('data', add);
    p.on('error', reject); p.on('close', code => resolve({ code, out, stdout })); // stdin stays open: the sign-in would end on a closed one
  });
}
export async function ready(style: Style): Promise<boolean> {
  const bin = toolPath(style); if (!bin) return false;
  const { code, out } = await run(bin, TOOLS[style].status, { timeout: 20_000 }).catch(() => ({ code: 1, out: '' }));
  return code === 0 && !/"loggedIn":\s*false/.test(out);
}
/** The same steps to type by hand */
export const manual = (style: Style) => { const t = TOOLS[style]; return [WIN ? `irm ${t.installer}.ps1 | iex` : `curl -fsSL ${t.installer}.sh | bash`, `${t.bin} ${t.login.join(' ')}`]; };
export async function install(style: Style, signal?: AbortSignal) {
  const cmd = manual(style)[0], o = { signal, env: { CODEX_NON_INTERACTIVE: '1' } };
  const { code, out } = WIN ? await run('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', cmd], o) : await run('/bin/bash', ['-c', 'set -o pipefail; ' + cmd], o);
  searchPath(true);
  if (code !== 0 || !toolPath(style)) throw new Error(`${TOOLS[style].name} ließ sich nicht installieren. ${out.trim().slice(-400)}`);
}
/** Opens the sign-in page in the browser and waits; onUrl gets the address in case no browser opens */
export async function login(style: Style, onUrl: (url: string) => void, signal?: AbortSignal) {
  const { code, out } = await run(toolPath(style), TOOLS[style].login, { signal, onText: t => { const u = t.match(/https:\/\/[^\s"'<>]+(?=\s)/); if (u) onUrl(u[0]); } });
  if (code !== 0 || !await ready(style)) throw new Error(`Die Anmeldung bei ${TOOLS[style].ki} hat nicht geklappt. ${out.trim().slice(-400)}`);
}

// ---------------------------------------------------------------- setup in the background, the page asks for the state
type Job = { style: Style; step: 'pruefen' | 'installieren' | 'anmelden'; url: string; error: string; manual: string[] };
// on globalThis: Next may load this module more than once
const G = globalThis as unknown as { laufwerkKi?: { job: Job; stop: AbortController }; laufwerkModelle?: { t: number; list: Model[] } };

export const aiJob = (): Job | null => G.laufwerkKi?.job ?? null;
export function cancelAi() { delete G.laufwerkModelle; G.laufwerkKi?.stop.abort(); delete G.laufwerkKi; }
const choose = (style: string, more: Partial<Choice> = {}) => writeJson(sharedPath('ki.json'), { style, ...more });
export function useNoAi() { cancelAi(); choose('keine'); }
/** Selects an AI; installs its program and signs in when needed. The choice is stored once everything works */
export async function setUpAi(style: Style) {
  cancelAi();
  const job: Job = { style, step: 'pruefen', url: '', error: '', manual: [] }, stop = new AbortController();
  G.laufwerkKi = { job, stop };
  try {
    if (!toolPath(style)) { job.step = 'installieren'; await install(style, stop.signal); }
    if (!await ready(style)) { job.step = 'anmelden'; await login(style, u => { job.url = u; }, stop.signal); }
    if (stop.signal.aborted) return;
    choose(style); delete G.laufwerkKi;
  } catch (e: any) { if (!stop.signal.aborted) { job.error = e.message; job.manual = manual(style); } }
}

// ---------------------------------------------------------------- model and reasoning level, chosen in the chat
export type Model = { id: string; name: string; efforts: string[] };
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
/** Codex names its models itself: the list depends on version and account */
async function codexModels(): Promise<Model[]> {
  const { stdout } = await run(toolPath('codex-cli'), ['debug', 'models'], { timeout: 30_000 });
  const all: any[] = JSON.parse(stdout).models;
  const list = all.filter(m => m.visibility === 'list' && !m.upgrade).sort((a, b) => a.priority - b.priority)
    .map(m => ({ id: String(m.slug), name: String(m.display_name || m.slug), efforts: EFFORTS.filter(e => m.supported_reasoning_levels?.some((l: any) => l.effort === e)) }));
  return [{ id: '', name: 'Standard', efforts: EFFORTS.filter(e => list.every(m => m.efforts.includes(e))) }, ...list];
}
/** Lines of `agy models`: name for --model, then the title; the thinking level is part of both, so there is no choice of its own */
async function geminiModels(): Promise<Model[]> {
  const { stdout } = await run(toolPath('gemini-cli'), ['models'], { timeout: 30_000 });
  return [{ id: '', name: 'Standard', efforts: [] }, ...[...stdout.matchAll(/^\s*([a-z][\w.-]+)\s{2,}(\S.*?)\s*$/gm)].map(m => ({ id: m[1], name: m[2], efforts: [] }))];
}
/** What the connected AI offers; the first entry is used until something is chosen */
export async function models(style: string): Promise<Model[]> {
  if (style === 'claude-cli') return [['', 'Sonnet'], ['opus', 'Opus'], ['haiku', 'Haiku']].map(([id, name]) => ({ id, name, efforts: EFFORTS }));
  if (style !== 'codex-cli' && style !== 'gemini-cli') return [];
  const old = G.laufwerkModelle;
  if (old && Date.now() - old.t < 6 * 3600_000) return old.list;
  const list = await (style === 'codex-cli' ? codexModels() : geminiModels());
  G.laufwerkModelle = { t: Date.now(), list };
  return list;
}
export async function setModel(style: string, model: unknown, effort: unknown) {
  const m = (await models(style)).find(x => x.id === model);
  if (!m || (effort !== '' && !m.efforts.includes(String(effort)))) throw new Error('Dieses Modell gibt es hier nicht');
  choose(style, { model: m.id, effort: String(effort) });
}
