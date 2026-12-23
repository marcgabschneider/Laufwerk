import './tmpdata';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import E from '../lib/engine';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

test('planner and coach share the principles, only the planner gets the distances; no placeholder left', async () => {
  const { renderPrompt } = await import('../lib/prompts');
  const planner = renderPrompt('planner', 'KONTEXTDATEN'), coach = renderPrompt('coach', 'KONTEXTDATEN');
  for (const p of [planner, coach]) { assert.match(p, /Mindestens ein Ruhetag pro Woche/); assert.match(p, /KONTEXTDATEN/); assert.doesNotMatch(p, /{{/); }
  assert.match(planner, /### Aufbau der Woche/); assert.doesNotMatch(coach, /### Aufbau der Woche/);
  assert.match(planner, /SPITZENUMFANG FÜR DIESE ZIELZEIT/); assert.match(read('../frontend/app.js'), /SPITZENUMFANG FÜR DIESE ZIELZEIT: /); // comes from the engine
  for (const p of [planner, coach]) assert.match(p, /### Katalog Marathon/);
  for (const p of [planner, coach]) assert.match(p, /30–60 g Kohlenhydrate pro Stunde/);
});

test('planner prompt explains every field of the plan form', () => {
  const md = read('prompts/planner.md'), app = read('../frontend/app.js');
  const form = app.slice(app.indexOf('function wizardHtml'), app.indexOf('function engineCtx'));
  const labels = [...form.matchAll(/<label class="f">([^<]+)</g)].map(m => m[1].trim());
  assert.ok(labels.length >= 8);
  labels.forEach(l => assert.ok(md.includes(l), `Feld „${l}“ fehlt in planner.md`));
});

test('distances: all four complete, with a catalog of valid workouts', () => {
  const md = read('prompts/distanzen.md');
  for (const d of ['5 km', '10 km', 'Halbmarathon', 'Marathon']) {
    const part = md.split(`\n### ${d}\n`)[1]?.split('\n### ')[0] || '';
    for (const k of ['Entscheidend', 'Wochen', 'Langer Lauf', 'Taper']) assert.ok(part.includes('- ' + k), `${d}: ${k}`);
  }
  const catalog = read('prompts/einheiten.md');
  for (const d of ['5 km', '10 km', 'Halbmarathon', 'Marathon']) {
    const part = catalog.split(`\n### Katalog ${d}\n`)[1]?.split('\n### ')[0] || '';
    assert.match(part, /\*\*Tempodauerlauf\*\* \(Kern\)/, d);
    const rows = part.split('\n').filter(l => /^\| (?!Einheit )/.test(l));
    assert.ok(rows.length >= 7, d);
    rows.forEach(r => assert.equal((r.match(/`/g) || []).length, 4, r)); // first and last stage
  }
  const dsl = [...(md + catalog).matchAll(/`((?:RUN|WU)[^`]+)`/g)].map(m => m[1]);
  dsl.forEach(d => assert.equal(E.validateDsl(E.expandPaces(d, 42195, 256)), null, d));
});

test('coach prompt names every tool for changes, and each exists', () => {
  const md = read('prompts/coach.md'), app = read('../frontend/app.js');
  for (const t of ['set_workout', 'move_workout', 'remove_workout', 'change_volume', 'change_plan', 'create_plan', 'set_strength', 'remove_strength', 'get_strength']) { assert.ok(md.includes('`' + t + '`'), t); assert.ok(app.includes(`name: '${t}'`), t); }
});
