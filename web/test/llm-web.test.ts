import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

// fake `claude`: answers with its own arguments, so the test sees which tools were enabled
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-cli-'));
process.env.CLAUDE_BIN = path.join(dir, 'claude.js'); // .js runs with node, also on Windows
fs.writeFileSync(process.env.CLAUDE_BIN, 'process.stdin.resume(); process.stdin.on("end", () => console.log(JSON.stringify({ result: JSON.stringify(process.argv.slice(2)) })));\n');
process.env.LAUFWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));

const req = (web: boolean) => ({ system: 's', messages: [{ role: 'user' as const, content: 'Plan suchen' }], maxTokens: 100, json: true, web });
function stubFetch(answer: (url: string, body: any) => any) {
  const calls: { url: string; body: any }[] = [];
  globalThis.fetch = (async (url: string, init: any) => { const body = JSON.parse(init.body); calls.push({ url, body }); return new Response(JSON.stringify(answer(url, body))); }) as any;
  return calls;
}
const env = (o: Record<string, string>) => { for (const k of ['LLM_API_STYLE', 'LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL']) delete process.env[k]; Object.assign(process.env, o); };

test('claude-cli: web tools only when asked', async () => {
  const { chat } = await import('../lib/llm');
  env({ LLM_API_STYLE: 'claude-cli', LLM_MODEL: 'sonnet' });
  const args = async (web: boolean) => JSON.parse(((await chat(req(web))).content[0] as any).text);
  const off = await args(false), on = await args(true);
  assert.equal(off[off.indexOf('--tools') + 1], '');
  assert.equal(on[on.indexOf('--tools') + 1], 'WebSearch,WebFetch');
});

test('anthropic: server tools and pause_turn continuation', async () => {
  const { chat } = await import('../lib/llm');
  env({ LLM_API_STYLE: 'anthropic', LLM_API_KEY: 'k', LLM_MODEL: 'claude-opus-5-5' });
  let n = 0;
  const calls = stubFetch(() => n++ === 0
    ? { content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }], stop_reason: 'pause_turn' }
    : { content: [{ type: 'web_search_tool_result', tool_use_id: 's1', content: [] }, { type: 'text', text: '{"title":"x"}' }], stop_reason: 'end_turn' });
  const res: any = await chat(req(true));
  assert.equal(res.content[0].text, '{"title":"x"}');
  assert.deepEqual(calls[0].body.tools.map((t: any) => t.type), ['web_search_20260318', 'web_fetch_20260318']);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.messages.at(-1).role, 'assistant', 'paused turn sent back');
});

test('openai: Responses API with web_search; Gemini: native google_search', async () => {
  const { chat } = await import('../lib/llm');
  env({ LLM_API_STYLE: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'gpt-5' });
  let calls = stubFetch(() => ({ output: [{ type: 'web_search_call' }, { type: 'message', content: [{ type: 'output_text', text: 'A' }] }] }));
  assert.equal((await chat(req(true)) as any).content[0].text, 'A');
  assert.match(calls[0].url, /api\.openai\.com\/v1\/responses$/);
  assert.deepEqual(calls[0].body.tools, [{ type: 'web_search' }]);

  env({ LLM_API_STYLE: 'openai', LLM_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai/', LLM_API_KEY: 'k', LLM_MODEL: 'gemini-2.5-flash' });
  calls = stubFetch(() => ({ candidates: [{ content: { parts: [{ text: 'G' }] } }] }));
  assert.equal((await chat(req(true)) as any).content[0].text, 'G');
  assert.equal(calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.deepEqual(calls[0].body.tools, [{ google_search: {} }]);
});

test('template mode: local model or failing search gives "no template", not an error', async () => {
  const { POST } = await import('../app/api/ai/route');
  const A = await import('../lib/auth');
  A.register('llm@example.de', 'langes-passwort-1');
  const cookie = `lw_session=${A.login('llm@example.de', 'langes-passwort-1').token}`;
  const ask = async () => { const r = await POST(new Request('http://x', { method: 'POST', headers: { cookie }, body: JSON.stringify({ mode: 'template', web: true, json: true, messages: [{ role: 'user', content: '5 km Plan' }] }) }) as any); return { status: r.status, j: await r.json() }; };
  env({ LLM_API_STYLE: 'openai', LLM_BASE_URL: 'http://localhost:1234/v1', LLM_MODEL: 'local' });
  let r = await ask();
  assert.equal(r.status, 200); assert.equal(r.j.content[0].text, 'null'); assert.match(r.j.note, /keine Websuche/);
  env({ LLM_API_STYLE: 'anthropic', LLM_API_KEY: 'k', LLM_MODEL: 'claude-opus-5-5' });
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: 'web search disabled' } }), { status: 400 })) as any;
  r = await ask();
  assert.equal(r.status, 200); assert.match(r.j.note, /web search disabled/);
});
