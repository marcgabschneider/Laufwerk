import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import './tmpdata';
import * as S from '../lib/store';
import * as I from '../lib/intervals';
import { lang } from '../lib/lang';
import { renderPrompt } from '../lib/prompts';
import { translator } from '../scripts/translate.mjs';

const read = (f: string) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const req = (l?: string) => new Request('http://127.0.0.1/', { headers: l ? { 'accept-language': l } : {} });

test('every German text of the app has an English version', () => {
  const dict = JSON.parse(read('frontend/en.json')), t = translator(dict);
  for (const f of ['frontend/app.js', 'frontend/spiel.js', 'engine/runengine.js', 'web/lib/claude-shim.js']) t.script(read(f));
  t.text(read('frontend/app.html'));
  assert.deepEqual([...t.missing], [], 'add them to frontend/en.json');
  assert.deepEqual(Object.keys(dict).filter(k => !t.used.has(k)), [], 'no longer in the app');
  for (const [k, v] of Object.entries<string | null>(dict)) if (v) {
    assert.deepEqual((v.match(/\{\d\}/g) || []).sort(), (k.match(/\{\d\}/g) || []).sort(), k);
    assert.ok(!v.includes('"') || k.includes('"'), 'a straight quote would end an attribute: ' + k);
  }
});

test('translating keeps the program: tags, inserted code and the texts of the athlete', () => {
  const t = translator({ 'Noch {0} Tage, {1}': '{1}: {0} days left', Titel: 'Title', Lauf: 'Run' });
  assert.equal(t.script('const a = `<b title="Titel">Noch ${n > 1 ? "Lauf" : f(`x`)} Tage, ${m}</b>` + titel;'), 'const a = `<b title="Title">${m}: ${n > 1 ? "Run" : f(`x`)} days left</b>` + titel;');
  t.script('const b = "Neuer Text ohne Übersetzung";'); assert.deepEqual([...t.missing], ['Neuer Text ohne Übersetzung']);
});

test('messages of the server are translated by pattern', async () => {
  const win: any = { fetch: async () => new Response(JSON.stringify({ error: 'Intervals.icu nicht erreichbar (Zeitüberschreitung)', name: 'Runden', errors: [{ error: 'Keine KI verbunden' }] })) };
  new Function('window', read('frontend/messages.js').replace('/*MESSAGES*/', read('frontend/en-messages.json')))(win);
  assert.deepEqual(await (await win.fetch('/api/x')).json(), { error: 'Intervals.icu cannot be reached (timeout)', name: 'Runden', errors: [{ error: 'No AI connected' }] });
  assert.equal(win.LW_SAY('Etwas anderes'), 'Etwas anderes');
});

test('language: setting before system; AI and watch follow', () => {
  S.runAs('lena', () => {
    assert.deepEqual([req('de-AT,de;q=0.9'), req('en-US'), req('fr'), req()].map(lang), ['de', 'en', 'en', 'de']);
    S.setDoc('profile', { profile: { language: 'en' } }); assert.equal(lang(req('de')), 'en');
    S.setDoc('profile', { profile: { language: 'de' } }); assert.equal(lang(req('en')), 'de');
    S.setDoc('profile', { profile: { language: null } }); assert.equal(lang(req('en')), 'en');
    assert.match(renderPrompt('coach', '', 'en'), /- Englisch, sachlich[\s\S]*## Language/); assert.match(renderPrompt('coach', ''), /- Deutsch, Du-Form, sachlich/);
    assert.doesNotMatch(renderPrompt('planner', ''), /## Language|{{/);
    const day = { date: '2027-01-01', title: 'x', dsl: 'WU 2km 5:30; 3x(1km 4:00, 2min Z1); CD 1km 5:30' };
    assert.deepEqual(I.dayToIntervals(day, null, null, 'en').description.match(/[A-Z][a-z-]+(?= \d)/g), ['Warm-up', 'Recovery', 'Cool-down']);
  });
});
