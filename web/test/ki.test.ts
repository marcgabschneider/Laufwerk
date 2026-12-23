import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import './tmpdata';
import * as K from '../lib/ki';
import { llmConfig, llmReady } from '../lib/llm';
import { DATA_DIR, runAs } from '../lib/store';

// fake tool: signed in once `login` ran; the sign-in waits like the real one and needs an open stdin
const flag = path.join(DATA_DIR, 'ok'), fake = path.join(DATA_DIR, 'tool.js'), styles = Object.keys(K.TOOLS) as K.Style[];
fs.writeFileSync(fake, `const fs=require('fs'),a=process.argv.slice(2).join(' '),f=${JSON.stringify(flag)};
if(/status$/.test(a)){const ok=fs.existsSync(f);console.log(JSON.stringify({loggedIn:ok},null,1));process.exit(ok?0:1)}
process.stdin.on('end',()=>process.exit(3)).resume();console.log('\\x1b[1mÖffne https://auth.example.org/x?a=1&b=2 \\x1b[0m im Browser');
setTimeout(()=>{if(process.env.LW_FAIL)process.exit(1);fs.writeFileSync(f,'');process.exit(0)},300)`);
for (const s of styles) process.env[K.TOOLS[s].own] = fake;
const signedOut = () => fs.rmSync(flag, { force: true });

test('sign-in: waits for the browser, reports the address, checks the result', async () => {
  for (const s of styles) {
    signedOut(); assert.equal(await K.ready(s), false);
    process.env.LW_FAIL = '1'; await assert.rejects(K.login(s, () => {}), /nicht geklappt/); delete process.env.LW_FAIL;
    const urls: string[] = []; await K.login(s, u => urls.push(u)); assert.equal(urls[0], 'https://auth.example.org/x?a=1&b=2'); assert.equal(await K.ready(s), true);
  }
});
test('choosing: stored only when it works, goes before the .env, can be cancelled or switched off', () => runAs('local', async () => {
  Object.assign(process.env, { LLM_API_STYLE: 'openai', LLM_API_KEY: 'k', LLM_MODEL: 'gpt-x' });
  assert.equal(K.chosenAi(), null); assert.equal(llmConfig().model, 'gpt-x');
  signedOut(); process.env.LW_FAIL = '1'; await K.setUpAi('gemini-cli'); delete process.env.LW_FAIL;
  assert.match(K.aiJob()!.error, /Gemini/); assert.match(K.aiJob()!.manual.join(), /antigravity\.google\/cli\/install.*agy login/); assert.equal(K.chosenAi(), null);
  const p = K.setUpAi('gemini-cli'); setTimeout(K.cancelAi, 150); await p; assert.equal(K.aiJob(), null); assert.equal(K.chosenAi(), null);
  await K.setUpAi('gemini-cli'); assert.equal(K.aiJob(), null); assert.equal(K.chosenAi(), 'gemini-cli');
  assert.deepEqual([llmConfig().style, llmConfig().model, llmReady()], ['gemini-cli', '', true], 'model of the .env belongs to the other AI');
  await K.setUpAi('claude-cli'); assert.equal(llmConfig().model, 'sonnet');
  await K.setModel('claude-cli', 'opus', 'high'); assert.deepEqual([llmConfig().model, (llmConfig() as any).effort], ['opus', 'high']);
  await assert.rejects(K.setModel('claude-cli', 'gpt', '')); await assert.rejects(K.setModel('gemini-cli', 'gibt-es-nicht', ''));
  await K.setUpAi('claude-cli'); assert.equal(llmConfig().model, 'sonnet', 'another sign-in starts with the default');
  K.useNoAi(); assert.equal(llmReady(), false, 'without AI although the .env has a key');
}));
test('path from the .env wins, a wrong one is ignored', () => {
  assert.equal(K.toolPath('codex-cli'), fake);
  process.env.CODEX_BIN = path.join(DATA_DIR, 'weg'); assert.notEqual(K.toolPath('codex-cli'), process.env.CODEX_BIN);
});
