import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
/*
 * KI-Anbindung im Hintergrund (Server). Zwei offizielle API-Formate:
 *  - LLM_API_STYLE=openai     Chat Completions  (OpenAI, Claude über https://api.anthropic.com/v1/,
 *                             Gemini/OpenRouter/Ollama/LM Studio/vLLM mit OpenAI-kompatiblem Endpunkt)
 *  - LLM_API_STYLE=anthropic  Claude Messages API (https://api.anthropic.com/v1)
 *  - LLM_API_STYLE=claude-cli Claude-Code-Kommandozeile (`claude -p`) mit dem angemeldeten Claude-Abo,
 *                             kein API-Schlüssel nötig. LLM_MODEL = Alias (sonnet, opus, haiku), CLAUDE_BIN optional.
 * Intern wird das Anthropic-Blockformat (text / tool_use / tool_result) verwendet.
 */
export type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: any } | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean };
export type Msg = { role: 'user' | 'assistant'; content: string | Block[] };
export type Tool = { name: string; description: string; input_schema: any };
export type ChatReq = { system: string; messages: Msg[]; tools?: Tool[]; maxTokens: number; json: boolean; quick?: boolean; web?: boolean };
export type ChatRes = { content: Block[]; stop_reason: 'end_turn' | 'tool_use' | 'max_tokens' };

export class LlmError extends Error { constructor(msg: string, public status = 502) { super(msg); } }

const CLAUDE_BIN = process.env.CLAUDE_BIN || path.join(os.homedir(), '.local/bin/claude');

export function llmConfig() {
  const raw = (process.env.LLM_API_STYLE || 'openai').toLowerCase();
  const style = raw === 'anthropic' ? 'anthropic' : raw === 'claude-cli' ? 'claude-cli' : 'openai';
  if (style === 'claude-cli') return { style, base: 'claude-cli', key: '', model: process.env.LLM_MODEL || 'sonnet', quickModel: process.env.LLM_MODEL_QUICK || '', jsonMode: false, embedBase: '', embedKey: '', embedModel: '' } as const;
  const base = (process.env.LLM_BASE_URL || (style === 'anthropic' ? 'https://api.anthropic.com/v1' : 'https://api.openai.com/v1')).replace(/\/+$/, '');
  return {
    style, base,
    key: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || '',
    quickModel: process.env.LLM_MODEL_QUICK || '',
    jsonMode: process.env.LLM_JSON_MODE ? process.env.LLM_JSON_MODE === '1' : /api\.openai\.com/.test(base),
    embedBase: (process.env.EMBEDDING_BASE_URL || (style === 'openai' ? base : '')).replace(/\/+$/, ''),
    embedKey: process.env.EMBEDDING_API_KEY || process.env.LLM_API_KEY || '',
    embedModel: process.env.EMBEDDING_MODEL || ''
  } as const;
}
export const llmReady = () => { const c = llmConfig(); if (c.style === 'claude-cli') return fs.existsSync(CLAUDE_BIN); return !!(c.model && (c.key || /localhost|127\.0\.0\.1/.test(c.base))); };

/** Provider has built-in web search: Claude (Abo/API), OpenAI, Gemini; not local or other OpenAI-compatible endpoints */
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
  const body: any = { model, messages, max_tokens: req.maxTokens };
  if (req.tools?.length) body.tools = req.tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
  else if (req.json && c.jsonMode) body.response_format = { type: 'json_object' };
  const j = await post(`${c.base}/chat/completions`, c.key ? { authorization: `Bearer ${c.key}` } : {}, body);
  const ch = j.choices?.[0]; const msg = ch?.message || {};
  const content: Block[] = [];
  if (msg.content) content.push({ type: 'text', text: msg.content });
  (msg.tool_calls || []).forEach((t: any, i: number) => { let input = {}; try { input = JSON.parse(t.function?.arguments || '{}'); } catch { /* empty */ } content.push({ type: 'tool_use', id: t.id || `call_${i}`, name: t.function?.name, input }); });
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

/** Web search call for OpenAI (Responses API) and Gemini (native API); text in, text out, no client tools */
async function chatWeb(c: ReturnType<typeof llmConfig>, model: string, req: ChatReq): Promise<ChatRes> {
  const input = transcript(req.messages);
  let text: string;
  if (/generativelanguage\.googleapis\.com/.test(c.base)) {
    const base = c.base.replace(/\/openai$/, '');
    const j = await post(`${base}/models/${model.replace(/^models\//, '')}:generateContent`, { 'x-goog-api-key': c.key }, {
      systemInstruction: { parts: [{ text: req.system }] }, contents: [{ role: 'user', parts: [{ text: input }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: req.maxTokens }
    });
    text = (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
  } else {
    const j = await post(`${c.base}/responses`, { authorization: `Bearer ${c.key}` }, { model, instructions: req.system, input, tools: [{ type: 'web_search' }], max_output_tokens: req.maxTokens });
    text = (j.output || []).filter((o: any) => o.type === 'message').flatMap((o: any) => o.content || []).filter((b: any) => b.type === 'output_text').map((b: any) => b.text).join('');
  }
  return { content: [{ type: 'text', text }], stop_reason: 'end_turn' };
}

// ---------------------------------------------------------------- Claude-Code-CLI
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

function runClaude(args: string[], stdin: string, timeoutMs = 240_000): Promise<any> {
  return new Promise((resolve, reject) => {
    // eigener leerer Arbeitsordner: keine Projektdateien, keine CLAUDE.md
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'laufwerk-coach-'));
    // eine .js-Datei (z. B. cli.js der Claude-CLI unter Windows) läuft mit Node
    const p = /\.m?js$/.test(CLAUDE_BIN) ? spawn(process.execPath, [CLAUDE_BIN, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'] }) : spawn(CLAUDE_BIN, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    const timer = setTimeout(() => { p.kill('SIGTERM'); reject(new LlmError('Claude hat nicht rechtzeitig geantwortet', 504)); }, timeoutMs);
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.on('error', e => { clearTimeout(timer); reject(new LlmError(`Claude-CLI nicht startbar (${CLAUDE_BIN}): ${e.message}`, 400)); });
    p.on('close', () => {
      clearTimeout(timer); fs.rm(cwd, { recursive: true, force: true }, () => {});
      let j: any; try { j = JSON.parse(out); } catch { return reject(new LlmError((err.trim() || out.trim() || 'Keine Antwort von Claude').slice(0, 300))); }
      if (j.is_error) return reject(new LlmError(String(j.result || j.subtype || 'Claude-Fehler').slice(0, 300), /limit/i.test(String(j.result)) ? 429 : /log ?in|auth/i.test(String(j.result)) ? 401 : 502));
      resolve(j);
    });
    p.stdin.write(stdin); p.stdin.end();
  });
}

async function chatClaudeCli(model: string, req: ChatReq): Promise<ChatRes> {
  const tools = req.tools || [];
  let system = req.system;
  if (tools.length) {
    system += '\n\nTOOLS\nDu kannst diese Funktionen aufrufen, indem du sie in "tool_calls" einträgst (name + input nach Schema). Die Ergebnisse bekommst du in der nächsten Runde als „Tool-Ergebnis“. Rufe nur Tools auf, wenn nötig; wenn du fertig bist, lass "tool_calls" leer und schreibe deine Antwort an den Athleten in "text".\n'
      + tools.map(t => `- ${t.name}: ${t.description}\n  Schema: ${JSON.stringify(t.input_schema)}`).join('\n');
  }
  const args = ['-p', '--output-format', 'json', '--model', model, '--tools', req.web ? 'WebSearch,WebFetch' : '', ...(req.web ? ['--allowedTools', 'WebSearch,WebFetch'] : []), '--system-prompt', system,
    '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands'];
  if (tools.length) args.push('--json-schema', TOOL_SCHEMA);
  const j = await runClaude(args, transcript(req.messages) + (req.json ? '' : '\n\n### Deine Antwort als Coach:'), req.json ? 600_000 : 240_000);
  if (!tools.length) return { content: [{ type: 'text', text: String(j.result || '') }], stop_reason: 'end_turn' };
  const so = j.structured_output || (() => { try { return JSON.parse(j.result); } catch { return { text: String(j.result || ''), tool_calls: [] }; } })();
  const content: Block[] = [];
  if (so.text && String(so.text).trim()) content.push({ type: 'text', text: String(so.text) });
  (so.tool_calls || []).forEach((t: any, i: number) => content.push({ type: 'tool_use', id: `cli_${Date.now()}_${i}`, name: String(t.name), input: t.input || {} }));
  return { content, stop_reason: (so.tool_calls || []).length ? 'tool_use' : 'end_turn' };
}

export async function chat(req: ChatReq): Promise<ChatRes> {
  const c = llmConfig();
  if (!llmReady()) throw new LlmError('KI nicht konfiguriert (LLM_MODEL / LLM_API_KEY in .env.local)', 400);
  const model = req.quick && c.quickModel ? c.quickModel : c.model;
  if (c.style === 'claude-cli') return chatClaudeCli(model, req);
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
