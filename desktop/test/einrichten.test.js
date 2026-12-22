const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { TOOLS, toolPath, ready, login, manual } = require('../einrichten');

// fake tool: signed in once `login` ran; the sign-in waits like the real one and needs an open stdin
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-ein-')), flag = path.join(dir, 'ok'), fake = path.join(dir, 'tool.js');
fs.writeFileSync(fake, `const fs=require('fs'),a=process.argv.slice(2).join(' '),f=${JSON.stringify(flag)};
if(/status$/.test(a)){const ok=fs.existsSync(f);console.log(JSON.stringify({loggedIn:ok},null,1));process.exit(ok?0:1)}
process.stdin.on('end',()=>process.exit(3)).resume();console.log('\\x1b[1mÖffne https://auth.example.org/x?a=1&b=2 \\x1b[0m im Browser');
setTimeout(()=>{if(process.env.LW_FAIL)process.exit(1);fs.writeFileSync(f,'');process.exit(0)},300)`);

test('sign-in: waits for the browser, reports the address, checks the result', async () => {
  for (const style of Object.keys(TOOLS)) {
    fs.rmSync(flag, { force: true }); assert.equal(await ready(style, fake), false);
    process.env.LW_FAIL = '1'; await assert.rejects(login(style, fake, () => {}), /nicht geklappt/); delete process.env.LW_FAIL;
    const urls = []; await login(style, fake, u => urls.push(u)); assert.equal(urls[0], 'https://auth.example.org/x?a=1&b=2'); assert.equal(await ready(style, fake), true);
  }
});
test('sign-in can be cancelled', async () => {
  fs.rmSync(flag, { force: true }); const c = new AbortController(); setTimeout(() => c.abort(), 50);
  await assert.rejects(login('codex-cli', fake, () => {}, c.signal), { name: 'AbortError' });
});
test('path from the settings wins, a wrong one is ignored; commands to type by hand', () => {
  assert.equal(toolPath('codex-cli', fake), fake); assert.notEqual(toolPath('codex-cli', path.join(dir, 'weg')), path.join(dir, 'weg'));
  assert.match(manual('claude-cli').join(), /https:\/\/claude\.ai\/install\.(sh|ps1).*claude auth login/); assert.match(manual('codex-cli').join(), /chatgpt\.com\/codex\/install.*codex login/);
});
