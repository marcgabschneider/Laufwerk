import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { choice, chosenAi, command, toolPath } from './ki';
/*
 * KI-Anbindung im Hintergrund (Server). In der App gewählt (siehe ki.ts) oder über LLM_API_STYLE in der .env:
 *  - LLM_API_STYLE=openai     Chat Completions  (OpenAI, Claude über https://api.anthropic.com/v1/,
 *                             Gemini/OpenRouter/Ollama/LM Studio/vLLM mit OpenAI-kompatiblem Endpunkt)
 *  - LLM_API_STYLE=anthropic  Claude Messages API (https://api.anthropic.com/v1)
 *  - LLM_API_STYLE=claude-cli Claude-Code-Kommandozeile (`claude -p`) mit dem angemeldeten Claude-Abo,
 *                             kein API-Schlüssel nötig. LLM_MODEL = Alias (sonnet, opus, haiku), CLAUDE_BIN optional.
 *  - LLM_API_STYLE=codex-cli  Codex-Kommandozeile (`codex exec`) mit dem angemeldeten ChatGPT-Abo, kein API-Schlüssel nötig.
 *                             LLM_MODEL leer = Empfehlung von Codex, CODEX_BIN optional.
 *  - LLM_API_STYLE=gemini-cli Antigravity-Kommandozeile von Google (`agy`) mit dem angemeldeten Google-Konto, kein API-Schlüssel nötig.
 *                             LLM_MODEL leer = Empfehlung von Google, AGY_BIN optional.
 * Intern wird das Anthropic-Blockformat (text / tool_use / tool_result) verwendet.
 */
export type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: any } | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };
export type Msg = { role: 'user' | 'assistant'; content: string | Block[] };
export type Tool = { name: string; description: string; input_schema: any };
export type ChatReq = { system: string; messages: Msg[]; tools?: Tool[]; maxTokens: number; json: boolean; quick?: boolean; web?: boolean; effort?: string; onText?: (soFar: string) => void };
export type ChatRes = { content: Block[]; stop_reason: 'end_turn' | 'tool_use' | 'max_tokens' };

export class LlmError extends Error { constructor(msg: string, public status = 502) { super(msg); } }

export function llmConfig() {
  const picked = choice(), effort = picked?.effort || '';
  const fromEnv = (process.env.LLM_API_STYLE || 'openai').toLowerCase(), raw = chosenAi() ?? fromEnv;
  // model, address and key of the .env belong to the AI chosen there; „keine“ ends up without any of them
  const env = raw === fromEnv ? process.env : {} as NodeJS.ProcessEnv;
  if (raw === 'claude-cli' || raw === 'codex-cli' || raw === 'gemini-cli') return { style: raw, base: raw, key: '', model: picked?.model || env.LLM_MODEL || (raw === 'claude-cli' ? 'sonnet' : ''), effort, quickModel: env.LLM_MODEL_QUICK || '', jsonMode: false, embedBase: '', embedKey: '', embedModel: '' } as const;
  const style = raw === 'anthropic' ? 'anthropic' : 'openai';
  const base = (env.LLM_BASE_URL || (style === 'anthropic' ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1')).replace(/\/+$/, '');
  return {
    style, base,
    key: env.LLM_API_KEY || '',
    model: env.LLM_MODEL || '',
    effort: '',
    quickModel: env.LLM_MODEL_QUICK || '',
    jsonMode: process.env.LLM_JSON_MODE ? process.env.LLM_JSON_MODE === '1' : /api\.openai\.com/.test(base),
    embedBase: (process.env.EMBEDDING_BASE_URL || (style === 'openai' ? base : '')).replace(/\/+$/, ''),
    embedKey: process.env.EMBEDDING_API_KEY || process.env.LLM_API_KEY || '',
    embedModel: process.env.EMBEDDING_MODEL || ''
  } as const;
}
export const llmReady = () => { const c = llmConfig(); if (c.style === 'claude-cli' || c.style === 'codex-cli' || c.style === 'gemini-cli') return !!toolPath(c.style); return !!(c.model && (c.key || /localhost|127\.0\.0\.1/.test(c.base))); };

/** Provider has built-in web search: Claude, ChatGPT and Gemini (account or API); not local or other OpenAI-compatible endpoints */
export const webSupported = () => { const c = llmConfig(); return c.style !== 'openai' || /api\.openai\.com|generativelanguage\.googleapis\.com/.test(c.base); };

const blocks = (c: string | Block[]): Block[] => typeof c === 'string' ? [{ type: 'text', text: c }] : c;

async function post(url: string, headers: Record<string, string>, body: unknown) {
  let r: Response;
  try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }); }
  catch (e: any) { throw new LlmError('KI-Endpunkt nicht erreichbar: ' + (e?.cause?.code || e.message)); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new LlmError(j?.error?.message || j?.message || `KI-Fehler ${r.status}`, r.status === 429 ? 429 : r.status === 401 || r.status === 403 ? 401 : 502);
  return j;
}

async function chatOpenAI(c: ReturnType<typeof llmConfig>, model: string, req: ChatReq): Promise<ChatRes> {
  const messages: any[] = [{ role: 'system', content: req.system }];
  for (const m of req.messages) {
    const bs = blocks(m.content);
    if (m.role === 'assistant') {
      const text = bs.filter(b => b.type === 'text').map((b: any) => b.text).join('');
      const calls = bs.filter(b => b.type === 'tool_use').map((b: any) => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      messages.push({ role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls } : {}) });
    } else {
      bs.filter(b => b.type === 'tool_result').forEach((b: any) => messages.push({ role: 'tool', tool_call_id: b.tool_use_id, content: b.content }));
      const text = bs.filter(b => b.type === 'text').map((b: any) => b.text).join('\n\n');
      if (text) messages.push({ role: 'user', content: text });
    }
  }
  // OpenAI itself: newer models reject max_tokens, and their hidden reasoning would count towards a limit
  const body: any = { model, messages, ...(/api\.openai\.com/.test(c.base) ? {} : { max_tokens: req.maxTokens }) };
  if (req.tools?.length) body.tools = req.tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
  else if (req.json && c.jsonMode) body.response_format = { type: 'json_object' };
  const j = await post(`${c.base}/chat/completions`, c.key ? { authorization: `Bearer ${c.key}` } : {}, body);
  const ch = j.choices?.[0]; const msg = ch?.message || {};
  const content: Block[] = [];
  if (msg.content) content.push({ type: 'text', text: msg.content });
  (msg.tool_calls || []).forEach((t: any, i: number) => { content.push({ type: 'tool_use', id: t.id || `call_${i}`, name: t.function?.name, input: parseInput(t.function?.arguments) }); });
  return { content, stop_reason: (msg.tool_calls || []).length ? 'tool_use' : ch?.finish_reason === 'length' ? 'max_tokens' : 'end_turn' };
}

async function chatAnthropic(c: ReturnType<typeof llmConfig>, model: string, req: ChatReq): Promise<ChatRes> {
  // merge consecutive same-role turns (Messages API requires alternation)
  const msgs: any[] = [];
  for (const m of req.messages) {
    const last = msgs[msgs.length - 1];
    if (last && last.role === m.role) last.content = [...blocks(last.content), ...blocks(m.content)];
    else msgs.push({ role: m.role, content: m.content });
  }
  const body: any = { model, max_tokens: req.maxTokens, system: req.system, messages: msgs };
  if (req.tools?.length) body.tools = req.tools;
  if (req.web) body.tools = [...(body.tools || []), { type: 'web_search_20260318', name: 'web_search', max_uses: 5 }, { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 5 }];
  let j = await post(`${c.base}/messages`, { 'x-api-key': c.key, 'anthropic-version': '2023-06-01' }, body);
  // server tools may pause a long turn: send the partial answer back so the server continues
  for (let i = 0; j.stop_reason === 'pause_turn' && i < 5; i++) {
    body.messages = [...msgs, { role: 'assistant', content: j.content }];
    j = await post(`${c.base}/messages`, { 'x-api-key': c.key, 'anthropic-version': '2023-06-01' }, body);
  }
  if (req.web) return { content: [{ type: 'text', text: (j.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('') }], stop_reason: 'end_turn' };
  return {
    content: (j.content || []).filter((b: any) => b.type === 'text' || b.type === 'tool_use'),
    stop_reason: j.stop_reason === 'tool_use' ? 'tool_use' : j.stop_reason === 'max_tokens' ? 'max_tokens' : 'end_turn'
  };
}

/** Web search call for OpenAI (Responses API, with the app functions) and Gemini (native API).
 *  shortcut: Gemini gets no app functions here, so its coach cannot change the plan; add them when the native API can mix both */
async function chatWeb(c: ReturnType<typeof llmConfig>, model: string, req: ChatReq): Promise<ChatRes> {
  const input = transcript(req.messages);
  let text: string, calls: Block[] = [];
  if (/generativelanguage\.googleapis\.com/.test(c.base)) {
    const base = c.base.replace(/\/openai$/, '');
    const j = await post(`${base}/models/${model.replace(/^models\//, '')}:generateContent`, { 'x-goog-api-key': c.key }, {
      systemInstruction: { parts: [{ text: req.system }] }, contents: [{ role: 'user', parts: [{ text: input }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: req.maxTokens }
    });
    text = (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
  } else {
    const j = await post(`${c.base}/responses`, { authorization: `Bearer ${c.key}` }, { model, instructions: req.system, input,
      tools: [{ type: 'web_search' }, ...(req.tools || []).map(t => ({ type: 'function', name: t.name, description: t.description, parameters: t.input_schema, strict: false }))] });
    calls = (j.output || []).filter((o: any) => o.type === 'function_call').map((o: any) => ({ type: 'tool_use', id: o.call_id, name: o.name, input: parseInput(o.arguments) }));
    text = (j.output || []).filter((o: any) => o.type === 'message').flatMap((o: any) => o.content || []).filter((b: any) => b.type === 'output_text').map((b: any) => b.text).join('');
  }
  return { content: [...(text || !calls.length ? [{ type: 'text' as const, text }] : []), ...calls], stop_reason: calls.length ? 'tool_use' : 'end_turn' };
}
const parseInput = (s: unknown) => { try { return JSON.parse(String(s || '{}')); } catch { return {}; } };

// ---------------------------------------------------------------- Kommandozeilen: Claude Code, Codex und Antigravity
const TOOL_SCHEMA = JSON.stringify({ type: 'object', properties: { text: { type: 'string' }, tool_calls: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, input: { type: 'object' } }, required: ['name', 'input'] } } }, required: ['text', 'tool_calls'] });

function transcript(messages: Msg[]) {
  const out: string[] = [];
  for (const m of messages) {
    for (const b of blocks(m.content)) {
      if (b.type === 'text' && b.text.trim()) out.push(`### ${m.role === 'user' ? 'Athlet' : 'Coach'}\n${b.text.trim()}`);
      else if (b.type === 'tool_use') out.push(`### Coach ruft Tool auf\n${b.name} ${JSON.stringify(b.input ?? {})}`);
      else if (b.type === 'tool_result') out.push(`### Tool-Ergebnis${b.is_error ? ' (Fehler)' : ''}\n${b.content}`);
    }
  }
  return out.join('\n\n');
}

/** Runs a command line tool in its own empty folder, so it sees no project files. files = extra input files; args get the folder; stopOn = message on stderr after which waiting is pointless */
function runCli(name: string, bin: string, args: (dir: string) => string[], stdin: string, timeoutMs: number, files: Record<string, string> = {}, stopOn?: RegExp, onLine?: (line: string) => void): Promise<{ out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'laufwerk-coach-'));
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(cwd, f), text);
    const done = () => { clearTimeout(timer); fs.rm(cwd, { recursive: true, force: true }, () => {}); };
    const c = command(bin, args(cwd)), p = spawn(c.bin, c.args, { cwd, env: c.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '', seen = 0;
    const timer = setTimeout(() => { p.kill('SIGTERM'); reject(new LlmError(`${name} hat nicht rechtzeitig geantwortet`, 504)); }, timeoutMs);
    p.stdout.setEncoding('utf8').on('data', d => { out += d; if (onLine) for (let i; (i = out.indexOf('\n', seen)) >= 0; seen = i + 1) onLine(out.slice(seen, i)); }); p.stderr.setEncoding('utf8').on('data', d => { err += d; if (stopOn?.test(err)) p.kill(); });
    p.on('error', e => { done(); reject(new LlmError(`${name}-CLI nicht startbar (${bin}): ${e.message}`, 400)); });
    p.on('close', () => { done(); resolve({ out, err }); });
    p.stdin.on('error', () => {}); // the tool ended before reading everything; its own message follows
    p.stdin.end(stdin);
  });
}
const cliError = (msg: string) => new LlmError(msg.slice(0, 300), /limit/i.test(msg) ? 429 : /log(ged)? ?in|auth/i.test(msg) ? 401 : 502);

/** The app functions as text: both command line tools return calls in their structured answer */
function appFunctions(tools: Tool[], inputAs = 'nach Schema', via = '') {
  return '\n\nAPP-FUNKTIONEN\nDie folgenden Funktionen führt Laufwerk für dich aus. Sie sind keine Tools, die du direkt aufrufen kannst: Ein direkter Aufruf (zum Beispiel get_workouts als Tool) schlägt immer fehl. Der einzige Weg ist deine strukturierte Antwort'
    + via + `: Trage dort in "tool_calls" name und input ${inputAs} ein und beende damit die Runde. Die Funktionen sind verfügbar; die Ergebnisse bekommst du in der nächsten Runde als „Tool-Ergebnis“. Sage nie, eine dieser Funktionen sei nicht verfügbar, sondern trage sie in "tool_calls" ein. Solange du Funktionen einträgst, bleibt "text" leer: Du kennst das Ergebnis noch nicht, also melde auch noch nichts als erledigt. Brauchst du keine mehr, lass "tool_calls" leer und schreibe deine Antwort an den Athleten in "text".\n`
    + tools.map(t => `- ${t.name}: ${t.description}\n  Schema: ${JSON.stringify(t.input_schema)}`).join('\n');
}
function cliAnswer(so: any): ChatRes {
  const content: Block[] = [];
  if (so.text && String(so.text).trim()) content.push({ type: 'text', text: String(so.text) });
  (so.tool_calls || []).forEach((t: any, i: number) => content.push({ type: 'tool_use', id: `cli_${Date.now()}_${i}`, name: String(t.name), input: (typeof t.input === 'string' ? parseInput(t.input) : t.input) || {} }));
  return { content, stop_reason: (so.tool_calls || []).length ? 'tool_use' : 'end_turn' };
}
const cliInput = (req: ChatReq) => transcript(req.messages) + (req.json ? '' : '\n\n### Deine Antwort als Coach:');
const cliTimeout = (req: ChatReq) => (req.json ? 600_000 : 240_000) * (/^(xhigh|max)$/.test(req.effort || '') ? 2 : 1); // thinking takes time

/** The beginning of the answer inside a structured answer that is still being written: {"text":"Hallo, de */
export function partialText(json: string): string {
  const m = /^\s*\{\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)/s.exec(json);
  try { return m ? JSON.parse(`"${m[1].replace(/\\u[0-9a-f]{0,3}$/i, '')}"`) : ''; } catch { return ''; }
}
/** Reads the events of `claude --include-partial-messages` and reports only the text for the athlete, no thinking and no searches */
function claudeLive(structured: boolean, onText: (soFar: string) => void) {
  let buf = '', on = false;
  return (line: string) => {
    let e: any; try { e = JSON.parse(line).event; } catch { return; }
    if (e?.type === 'content_block_start') { on = structured ? e.content_block?.name === 'StructuredOutput' : e.content_block?.type === 'text'; if (on) buf = ''; }
    const d = on && e?.type === 'content_block_delta' && (structured ? e.delta?.partial_json : e.delta?.text);
    if (d) { buf += d; const t = structured ? partialText(buf) : buf; if (t.trim()) onText(t); }
  };
}

// shortcut: only Claude Code shows its answer live; the Codex and Antigravity command lines give out finished messages, the APIs would need streaming requests
async function chatClaudeCli(model: string, req: ChatReq): Promise<ChatRes> {
  const tools = req.tools || [];
  // these are functions of the app, not tools of the CLI: a direct call ends in "No such tool available" and the coach gives up
  const system = req.system + (tools.length ? appFunctions(tools, 'nach Schema', ' (StructuredOutput)') : '');
  const args = (dir: string) => ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--model', model, ...(req.effort ? ['--effort', req.effort] : []), '--tools', req.web ? 'WebSearch,WebFetch' : '', ...(req.web ? ['--allowedTools', 'WebSearch,WebFetch'] : []), '--system-prompt-file', path.join(dir, 'system.md'), // a file: Windows allows 32,767 characters per command line
    '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands', ...(tools.length ? ['--json-schema', TOOL_SCHEMA] : [])];
  const { out, err } = await runCli('Claude', toolPath('claude-cli'), args, cliInput(req), cliTimeout(req), { 'system.md': system }, undefined, req.onText && claudeLive(!!tools.length, req.onText));
  const j = out.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }).filter(e => e.type === 'result').pop();
  if (!j) throw new LlmError((err.trim() || out.trim() || 'Keine Antwort von Claude').slice(0, 300));
  if (j.is_error) throw cliError(String(j.result || j.subtype || 'Claude-Fehler'));
  if (!tools.length) return { content: [{ type: 'text', text: String(j.result || '') }], stop_reason: 'end_turn' };
  return cliAnswer(j.structured_output || (() => { try { return JSON.parse(j.result); } catch { return { text: String(j.result || '') }; } })());
}

// OpenAI only accepts closed schemas, so the input of a function travels as JSON text
const STRICT_SCHEMA = JSON.stringify({ type: 'object', additionalProperties: false, properties: { text: { type: 'string' }, tool_calls: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { name: { type: 'string' }, input: { type: 'string' } }, required: ['name', 'input'] } } }, required: ['text', 'tool_calls'] });
// Codex is a coding agent: without these switches the model could run commands and read any file on this computer.
// An unknown name makes Codex stop with an error, so a version without a switch never runs unprotected.
const CODEX_OFF = ['shell_tool', 'view_image', 'apps', 'plugins', 'browser_use', 'computer_use', 'image_generation', 'hooks', 'tool_suggest', 'goals', 'sleep_tool'];

// Its own defaults suit a coding agent, the least thinking and the shortest answers: set here for a coach, more for plans
async function chatCodexCli(model: string, req: ChatReq): Promise<ChatRes> {
  const tools = req.tools || [];
  const args = (dir: string) => ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '--sandbox', 'read-only', '--no-subagents', ...CODEX_OFF.flatMap(f => ['--disable', f]),
    ...(model ? ['--model', model] : []), ...(tools.length ? ['--output-schema', path.join(dir, 'schema.json')] : []),
    ...[`model_instructions_file=${JSON.stringify(path.join(dir, 'system.md'))}`, `web_search="${req.web ? 'live' : 'disabled'}"`, 'approval_policy="never"',
      `model_reasoning_effort="${req.effort || (req.quick ? 'low' : req.json ? 'high' : 'medium')}"`, 'model_verbosity="medium"', 'skills.include_instructions=false', 'include_environment_context=false', 'include_permissions_instructions=false'].flatMap(c => ['-c', c]), '-'];
  const { out, err } = await runCli('Codex', toolPath('codex-cli'), args, cliInput(req), cliTimeout(req),
    { 'system.md': req.system + (tools.length ? appFunctions(tools, 'als JSON-Text nach Schema') : '') + '\n\nDer Athlet sieht nur deine abschließende Antwort: Alles Wichtige und jede Rückfrage gehört dort hinein, nicht in Zwischenmeldungen oder Nachrichten-Tools.', 'schema.json': STRICT_SCHEMA });
  const events = out.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
  const text = events.filter(e => e.type === 'item.completed' && e.item?.type === 'agent_message').pop()?.item.text;
  if (text == null || !events.some(e => e.type === 'turn.completed')) {
    const msg = events.filter(e => e.type === 'turn.failed' || e.type === 'error').map(e => e.error?.message || e.message).pop() || (err.match(/^error: .*/im) || [err.trim()])[0] || 'Keine Antwort von Codex';
    if (/not logged in/i.test(msg)) throw new LlmError('ChatGPT ist nicht angemeldet: unter Einstellungen → KI neu verbinden', 401);
    if (/unknown feature flag|unknown configuration|unexpected argument/i.test(msg)) throw new LlmError('Diese Codex-Version passt nicht zu Laufwerk, bitte Codex aktualisieren (' + msg.slice(0, 120) + ')', 400);
    throw cliError(msg);
  }
  if (!tools.length) return { content: [{ type: 'text', text }], stop_reason: 'end_turn' };
  try { return cliAnswer(JSON.parse(text)); } catch { return cliAnswer({ text }); }
}

// Antigravity is a coding agent too and would read any file on this computer. It has no switch for its tools, but deny rules
// win over every other setting; web search needs none of these permissions
const AGY_DENY = ['read_file(*)', 'write_file(*)', 'command(*)', 'unsandboxed(*)', 'mcp(*)', 'execute_url(*)', 'download_url(*)'];
const AGY_MAX_BYTES = 185_000; // measured with 1.6.2: longer messages are cut off without a word

async function chatGeminiCli(model: string, req: ChatReq): Promise<ChatRes> {
  const tools = req.tools || [], bin = toolPath('gemini-cli');
  const args = (dir: string) => ['--input-format', 'stream-json', '--output-format', 'stream-json', '--no-server', '--disable-slash-commands', '--settings', path.join(dir, 'settings.json'),
    ...(model ? ['--model', model] : []), ...(tools.length ? ['--json-schema', path.join(dir, 'schema.json')] : [])];
  // there is no switch for a system prompt either
  const content = `Du arbeitest hier nicht als Programmierer, sondern genau in der folgenden Rolle. Dateien, Befehle und Unteragenten sind gesperrt; ${req.web ? 'die Websuche darfst du nutzen' : 'nutze auch keine Websuche'}.\n\n${req.system}${tools.length ? appFunctions(tools, 'als JSON-Text nach Schema', ' (finish)') : ''}\n\n# Gespräch\n\n${cliInput(req)}`;
  if (Buffer.byteLength(content) > AGY_MAX_BYTES) throw new LlmError('Die Anfrage ist für Gemini zu lang, bitte einen neuen Chat beginnen', 400);
  const { out, err } = await runCli('Gemini', bin, args, JSON.stringify({ event: 'user', message: { content } }) + '\n', cliTimeout(req),
    { 'settings.json': JSON.stringify({ permissions: { deny: req.web ? AGY_DENY : [...AGY_DENY, 'read_url(*)'] } }), 'schema.json': STRICT_SCHEMA }, /Authentication required/);
  if (/authentication required/i.test(err)) throw new LlmError('Gemini ist nicht angemeldet: unter Einstellungen → KI neu verbinden', 401);
  const r = out.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }).filter(e => e.event === 'result').pop()?.result;
  // Antigravity keeps every conversation on disk: remove this one again, it holds training data
  if (r?.conversation_id) { const c = command(bin, ['conversations', 'clean', '--yes', r.conversation_id]); spawn(c.bin, c.args, { env: c.env, windowsHide: true, stdio: 'ignore' }).on('error', () => {}); }
  if (r?.status !== 'SUCCESS' || !(r.structured_output || String(r.response || '').trim())) throw cliError(String(r?.error || err.trim() || 'Keine Antwort von Gemini'));
  if (!tools.length) return { content: [{ type: 'text', text: String(r.response) }], stop_reason: 'end_turn' };
  return cliAnswer(r.structured_output || { text: r.response });
}

export async function chat(req: ChatReq): Promise<ChatRes> {
  const c = llmConfig();
  if (!llmReady()) throw new LlmError('Keine KI verbunden: unter Einstellungen → KI auswählen', 400);
  const model = req.quick && c.quickModel ? c.quickModel : c.model;
  req = { ...req, effort: req.quick ? '' : c.effort }; // small questions in between stay quick
  if (c.style === 'claude-cli') return chatClaudeCli(model, req);
  if (c.style === 'codex-cli') return chatCodexCli(model, req);
  if (c.style === 'gemini-cli') return chatGeminiCli(model, req);
  if (c.style === 'anthropic') return chatAnthropic(c, model, req);
  return req.web && webSupported() ? chatWeb(c, model, req) : chatOpenAI(c, model, req);
}

/** OpenAI-compatible /embeddings; returns null when no embedding model is configured */
export async function embed(texts: string[]): Promise<number[][] | null> {
  const c = llmConfig();
  if (!c.embedModel || !c.embedBase || !texts.length) return null;
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 64) {
    const j = await post(`${c.embedBase}/embeddings`, c.embedKey ? { authorization: `Bearer ${c.embedKey}` } : {}, { model: c.embedModel, input: texts.slice(i, i + 64) });
    (j.data || []).sort((a: any, b: any) => a.index - b.index).forEach((d: any) => out.push(d.embedding));
  }
  return out;
}
