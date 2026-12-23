import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

// fake `claude`: answers with its own arguments, so the test sees which tools were enabled
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-cli-'));
process.env.CLAUDE_BIN = path.join(dir, 'claude.js'); // .js runs with node, also on Windows
fs.writeFileSync(process.env.CLAUDE_BIN, 'process.stdin.resume(); process.stdin.on("end", () => console.log(JSON.stringify({ type: "result", result: JSON.stringify(process.argv.slice(2)) })));\n');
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

test('claude-cli: the answer arrives while it is written, without thinking or searches', async () => {
  const { chat, partialText } = await import('../lib/llm');
  assert.equal(partialText('{"text": "Hallo \\"du\\"\\nZeile\\u00'), 'Hallo "du"\nZeile'); assert.equal(partialText('{"text":"a\\'), 'a');
  assert.equal(partialText('{"tool_calls":[{"input":{"text":"intern'), '');
  const ev = (e: any) => ({ type: 'stream_event', event: e }), start = (b: any) => ev({ type: 'content_block_start', content_block: b }), so = (t: string) => ev({ type: 'content_block_delta', delta: { partial_json: t } });
  const lines = [start({ type: 'thinking' }), ev({ type: 'content_block_delta', delta: { thinking: 'geheim' } }), start({ type: 'tool_use', name: 'WebSearch' }), so('{"text":"suche'),
    start({ type: 'tool_use', name: 'StructuredOutput' }), so('{"text":"Lauf '), so('locker"'), so(',"tool_calls":[]}'), { type: 'result', structured_output: { text: 'Lauf locker', tool_calls: [] } }];
  const bin = process.env.CLAUDE_BIN; process.env.CLAUDE_BIN = path.join(dir, 'live.js');
  fs.writeFileSync(process.env.CLAUDE_BIN, `process.stdin.resume(); process.stdin.on('end', () => console.log(${JSON.stringify(lines.map(l => JSON.stringify(l)).join('\n'))}));`);
  env({ LLM_API_STYLE: 'claude-cli', LLM_MODEL: 'sonnet' }); const got: string[] = [];
  const r: any = await chat({ ...req(true), json: false, tools: [{ name: 'x', description: 'x', input_schema: {} }], onText: t => got.push(t) });
  process.env.CLAUDE_BIN = bin;
  assert.deepEqual([...new Set(got)], ['Lauf ', 'Lauf locker']); assert.equal(r.content[0].text, 'Lauf locker');
  const { liveAnswer } = await import('../lib/keepalive');
  const out = async (f: any) => (await liveAnswer(f).text()).trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(await out(async (say: any) => { say('Ha'); say('Hallo'); say('Neu'); return Response.json({ a: 1 }); }), [{ d: 'Ha' }, { d: 'llo' }, { t: 'Neu' }, { res: { a: 1 } }]);
  assert.deepEqual(await out(async () => Response.json({ error: 'x' }, { status: 429 })), [{ error: 'x', status: 429 }]);
});

test('claude-cli: a long system prompt arrives whole, also on Windows', async () => {
  const { chat } = await import('../lib/llm');
  const bin = process.env.CLAUDE_BIN; process.env.CLAUDE_BIN = path.join(dir, 'long.js');
  fs.writeFileSync(process.env.CLAUDE_BIN, `process.stdin.resume(); process.stdin.on('end', () => { const a = process.argv; console.log(JSON.stringify({ type: 'result', result: String(require('fs').readFileSync(a[a.indexOf('--system-prompt-file') + 1], 'utf8').length) })); });`);
  env({ LLM_API_STYLE: 'claude-cli', LLM_MODEL: 'sonnet' });
  const r: any = await chat({ ...req(false), system: 'x'.repeat(60_000) });
  process.env.CLAUDE_BIN = bin; assert.equal(r.content[0].text, '60000');
});

test('codex-cli: no commands or files, functions through the answer, readable errors', async () => {
  const { chat } = await import('../lib/llm');
  env({ LLM_API_STYLE: 'codex-cli' });
  // fake `codex`: stores what it got and answers with the events in FAKE_CODEX
  process.env.CODEX_BIN = path.join(dir, 'codex.js'); const seen = path.join(dir, 'codex.json');
  fs.writeFileSync(process.env.CODEX_BIN, `const fs=require('fs');let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>{fs.writeFileSync(${JSON.stringify(seen)},JSON.stringify({args:process.argv.slice(2),stdin:s,system:fs.readFileSync('system.md','utf8'),schema:JSON.parse(fs.readFileSync('schema.json'))}));const f=JSON.parse(process.env.FAKE_CODEX);if(f.err)console.error(f.err);(f.out||[]).forEach(e=>console.log(JSON.stringify(e)))});`);
  const fake = (f: any) => { process.env.FAKE_CODEX = JSON.stringify(f); };
  const say = (text: string) => ({ out: [{ type: 'turn.started' }, { type: 'item.completed', item: { type: 'agent_message', text } }, { type: 'turn.completed' }] });
  const tools = [{ name: 'move_workout', description: 'verschiebt', input_schema: { type: 'object' } }];

  fake(say('{"text":"","tool_calls":[{"name":"move_workout","input":"{\\"from\\":\\"2026-12-22\\"}"}]}'));
  const res: any = await chat({ ...req(true), system: 'Grüße ' + 'x'.repeat(40_000), json: false, tools }); // longer than a Windows command line
  assert.equal(res.stop_reason, 'tool_use'); assert.deepEqual(res.content[0].input, { from: '2026-12-22' });
  let got = JSON.parse(fs.readFileSync(seen, 'utf8')); const a: string[] = got.args;
  for (const f of ['shell_tool', 'view_image', 'apps', 'plugins']) assert.equal(a[a.indexOf(f) - 1], '--disable', f);
  assert.equal(a[a.indexOf('--sandbox') + 1], 'read-only'); assert.ok(a.includes('--ignore-user-config') && a.includes('web_search="live"') && a.includes('--output-schema') && !a.includes('--model'));
  assert.match(got.system, /^Grüße x+[^]*APP-FUNKTIONEN[^]*move_workout/); assert.match(got.stdin, /Plan suchen/);
  assert.equal(got.schema.properties.tool_calls.items.additionalProperties, false);

  env({ LLM_API_STYLE: 'codex-cli', LLM_MODEL: 'gpt-x' }); fake(say('{"weeks":[]}'));
  assert.equal((await chat(req(false)) as any).content[0].text, '{"weeks":[]}');
  got = JSON.parse(fs.readFileSync(seen, 'utf8')); assert.ok(got.args.includes('web_search="disabled"') && got.args.some((x: string) => /^model_reasoning_effort="(low|medium|high)"$/.test(x)) && got.args.includes('model_verbosity="medium"') && !got.args.includes('--output-schema')); assert.equal(got.args[got.args.indexOf('--model') + 1], 'gpt-x');

  fake({ err: 'WARNING: x\nError: Not logged in. Run `codex login` or set CODEX_API_KEY.' }); await assert.rejects(chat(req(false)), /nicht angemeldet.*Einstellungen/);
  fake({ err: 'Error: Unknown feature flag: view_image' }); await assert.rejects(chat(req(false)), /aktualisieren/);
  fake({ out: [{ type: 'turn.failed', error: { message: 'You hit your usage limit' } }] }); await assert.rejects(chat(req(false)), (e: any) => e.status === 429);
});

test('gemini-cli: files and commands denied, functions through the answer, readable errors', async () => {
  const { chat } = await import('../lib/llm');
  env({ LLM_API_STYLE: 'gemini-cli' });
  process.env.AGY_BIN = path.join(dir, 'agy.js'); const seen = path.join(dir, 'agy.json');
  fs.writeFileSync(process.env.AGY_BIN, `const fs=require('fs');if(process.argv[2]==='conversations'){fs.writeFileSync(${JSON.stringify(seen + '.clean')},process.argv.slice(2).join(' '));process.exit()}let s='';const f=JSON.parse(process.env.FAKE_AGY);if(f.err)console.error(f.err);process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>{if(f.hang)return setTimeout(()=>{},60000);const a=process.argv.slice(2),at=k=>a[a.indexOf(k)+1];fs.writeFileSync(${JSON.stringify(seen)},JSON.stringify({args:a,msg:JSON.parse(s).message.content,settings:JSON.parse(fs.readFileSync(at('--settings')))}));console.log('{"event":"init"}');console.log(JSON.stringify({event:'result',result:f.result}))});`);
  const fake = (f: any) => { process.env.FAKE_AGY = JSON.stringify(f); }, got = () => JSON.parse(fs.readFileSync(seen, 'utf8'));
  const tools = [{ name: 'set_workout', description: 'legt an', input_schema: { type: 'object' } }];

  fake({ result: { conversation_id: 'c1', status: 'SUCCESS', response: '', structured_output: { text: '', tool_calls: [{ name: 'set_workout', input: '{"date":"2026-12-24"}' }] } } });
  const res: any = await chat({ ...req(true), system: 'Grüße', json: false, tools });
  assert.equal(res.stop_reason, 'tool_use'); assert.deepEqual(res.content[0].input, { date: '2026-12-24' });
  for (const d of ['read_file(*)', 'write_file(*)', 'command(*)', 'unsandboxed(*)', 'mcp(*)']) assert.ok(got().settings.permissions.deny.includes(d), d);
  assert.ok(!got().settings.permissions.deny.includes('read_url(*)')); assert.ok(got().args.includes('--json-schema')); assert.match(got().msg, /Grüße[^]*APP-FUNKTIONEN[^]*set_workout[^]*Plan suchen/);

  fake({ result: { status: 'SUCCESS', response: '{"weeks":[]}' } });
  assert.equal((await chat(req(false)) as any).content[0].text, '{"weeks":[]}'); assert.ok(got().settings.permissions.deny.includes('read_url(*)') && !got().args.includes('--json-schema'));
  assert.equal(fs.readFileSync(seen + '.clean', 'utf8'), 'conversations clean --yes c1', 'conversation removed from the disk');

  fake({ err: 'Authentication required. Please visit the URL', hang: true }); await assert.rejects(chat(req(false)), (e: any) => e.status === 401 && /Einstellungen/.test(e.message));
  fake({ result: { status: 'ERROR', error: 'quota limit reached' } }); await assert.rejects(chat(req(false)), (e: any) => e.status === 429);
  await assert.rejects(chat({ ...req(false), system: 'ü'.repeat(100_000) }), /zu lang/);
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
  assert.equal(calls[0].body.max_output_tokens, undefined);

  // the coach searches and changes the plan in the same call
  calls = stubFetch(() => ({ output: [{ type: 'function_call', call_id: 'c1', name: 'move_workout', arguments: '{"to":"x"}' }] }));
  const r2: any = await chat({ ...req(true), tools: [{ name: 'move_workout', description: 'd', input_schema: { type: 'object' } }] });
  assert.deepEqual(r2, { content: [{ type: 'tool_use', id: 'c1', name: 'move_workout', input: { to: 'x' } }], stop_reason: 'tool_use' });
  assert.equal(calls[0].body.tools[1].name, 'move_workout');

  // plan creation: newer OpenAI models reject max_tokens, other endpoints keep it
  calls = stubFetch(() => ({ choices: [{ message: { content: 'P' } }] }));
  await chat(req(false)); assert.equal('max_tokens' in calls[0].body, false);
  env({ LLM_API_STYLE: 'openai', LLM_BASE_URL: 'http://localhost:11434/v1', LLM_MODEL: 'qwen' });
  await chat(req(false)); assert.equal(calls[1].body.max_tokens, 100);

  env({ LLM_API_STYLE: 'openai', LLM_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai/', LLM_API_KEY: 'k', LLM_MODEL: 'gemini-2.5-flash' });
  calls = stubFetch(() => ({ candidates: [{ content: { parts: [{ text: 'G' }] } }] }));
  assert.equal((await chat(req(true)) as any).content[0].text, 'G');
  assert.equal(calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.deepEqual(calls[0].body.tools, [{ google_search: {} }]);
});

test('plan mode: no web search, one call with the built-in knowledge; the coach may search', async () => {
  const { POST } = await import('../app/api/ai/route');
  env({ LLM_API_STYLE: 'anthropic', LLM_API_KEY: 'k', LLM_MODEL: 'claude-opus-5-5' });
  const calls = stubFetch(() => ({ content: [{ type: 'text', text: '{"weeks":[]}' }], stop_reason: 'end_turn' }));
  const ask = (mode: string) => POST(new Request('http://x', { method: 'POST', body: JSON.stringify({ mode, web: true, json: true, messages: [{ role: 'user', content: 'PLANAUFTRAG' }] }) }) as any);
  assert.equal((await (await ask('plan')).json()).content[0].text, '{"weeks":[]}');
  assert.equal(calls.length, 1); assert.equal(calls[0].body.tools, undefined);
  assert.match(JSON.stringify(calls[0].body.system), /### Aufbau der Woche/);
  await ask('coach');
  assert.equal(calls[1].body.tools[0].type, 'web_search_20260318');
});

test('slow answers: spaces keep the request alive, errors stay visible, quick answers unchanged', async () => {
  const { keepAlive } = await import('../lib/keepalive');
  const later = (r: Response) => new Promise<Response>(res => setTimeout(() => res(r), 60));
  const quick = Response.json({ error: 'x' }, { status: 429 });
  assert.equal(await keepAlive(Promise.resolve(quick), 50), quick);
  const text = await (await keepAlive(later(Response.json({ a: 1 })), 10)).text();
  assert.match(text, /^ {2,}{/); assert.deepEqual(JSON.parse(text), { a: 1 });
  assert.deepEqual(await (await keepAlive(later(quick.clone()), 10)).json(), { error: 'x', status: 429 });
});
