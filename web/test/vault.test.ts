import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

import './tmpdata';
import * as S from '../lib/store';
import * as V from '../lib/vault';
import E from '../lib/engine';
const inUser = (uid: string, fn: () => void) => () => S.runAs(uid, fn);
const read = (rel: string) => fs.readFileSync(S.vaultPath(rel), 'utf8');

test('note: round trip, "## Notizen" kept, broken frontmatter reported and not overwritten', inUser('n', () => {
  const f = S.vaultPath('X.md');
  V.writeNote(f, { a: 1, list: [{ b: 'x: y' }] }, '# X\n');
  assert.deepEqual(V.readNote(f)!.data, { a: 1, list: [{ b: 'x: y' }] });
  fs.appendFileSync(f, '\n## Notizen\nmeins\n');
  V.writeNote(f, { a: 2 }, '# X neu\n');
  assert.match(read('X.md'), /# X neu[\s\S]*## Notizen\nmeins/);
  fs.writeFileSync(f, '---\na: [1,\n---\ntext\n');
  assert.equal(V.writeNote(f, { a: 3 }, 'neu'), false);
  assert.equal(read('X.md'), '---\na: [1,\n---\ntext\n');
  assert.equal(V.vaultErrors()[0].file, 'X.md');
}));

test('profile, garmin, vorlage: round trip and hand edit', inUser('p', () => {
  S.setDoc('profile', { profile: { maxHR: 190, efforts: [{ distance: 10000, time: 2400, date: '2026-01-01' }] }, updatedAt: 'u' });
  assert.deepEqual(S.getDoc('profile'), { profile: { maxHR: 190, efforts: [{ distance: 10000, time: 2400, date: '2026-01-01' }] }, updatedAt: 'u' });
  fs.writeFileSync(S.vaultPath('Profil.md'), read('Profil.md').replace('maxHR: 190', 'maxHR: 185'));
  assert.equal(S.getDoc('profile').profile.maxHR, 185);
  assert.match(read('Profil.md'), /\[\[Leistung\]\]/);
  S.setDoc('garmin', { vo2max: 55, vo2maxDate: '2026-12-01' });
  S.setDoc('garmin', { vo2max: 56, vo2maxDate: '2026-12-05' });
  assert.deepEqual(S.getDoc('garmin').vo2max_verlauf, [{ datum: '2026-12-01', wert: 55 }, { datum: '2026-12-05', wert: 56 }]);
  const tpl = { title: '10 km in 40 min', source: 'x', url: 'https://x', weeks: [{ index: 1, days: [{ dow: 1, title: 'Intervalle', dsl: 'RUN 5x1km @4:00' }] }] };
  S.setDoc('vorlage', tpl);
  assert.deepEqual(S.getDoc('vorlage'), tpl);
}));

test('plan: weeks as notes with links, removed weeks deleted, delete removes all', inUser('pl', () => {
  const wk = (i: number) => ({ index: i, start: E.isoDate(E.addDays(E.parseDate('2026-12-07'), 7 * (i - 1))), phaseLabel: 'Aufbau', targetKm: 50,
    days: [{ dow: 1, date: '2026-12-08', title: 'Intervalle', dsl: 'RUN 15min Z2 + 5x1km @T + 10min Z1', notes: 'locker' }] });
  const plan = { goal: { name: '10 km', distance: 10000, raceDate: '2027-01-10', targetTime: 2400 }, rpPace: 240, template: { title: 'T' }, weeks: [wk(1), wk(2), wk(3)] };
  S.setDoc('plan', { plan });
  assert.deepEqual(S.getDoc('plan'), { plan });
  assert.match(read('Plan/W01 2026-12-07.md'), /\[\[Plan\]\][\s\S]*\[\[2026-W50\]\][\s\S]*`RUN 15min/);
  assert.match(read('Plan.md'), /\[\[W02 2026-12-14\]\][\s\S]*/);
  S.setDoc('plan', { plan: { ...plan, weeks: [wk(1)] } });
  assert.deepEqual(fs.readdirSync(S.vaultPath('Plan')), ['W01 2026-12-07.md']);
  S.deleteDoc('plan');
  assert.equal(S.getDoc('plan'), null);
  assert.deepEqual(fs.readdirSync(S.vaultPath('Plan')), []);
}));

test('strength sessions: own note next to the runs, known to the coach', inUser('kr', () => {
  const items = [{ date: '2026-12-08', title: 'Beine und Rumpf', min: 40, notes: 'Kniebeugen 3×8\nPlank 3×45 s' }];
  S.setDoc('kraft', { items }); assert.deepEqual(S.getDoc('kraft'), { items });
  assert.match(read('Krafttraining.md'), /## Geplantes Krafttraining[\s\S]*Di 2026-12-08\*\* Beine und Rumpf, 40 min: Kniebeugen 3×8; Plank/);
  S.deleteDoc('kraft'); assert.equal(S.getDoc('kraft'), null);
}));

test('checkins and chat: round trip with multi-line answers', inUser('c', () => {
  const items = [{ date: '2026-12-05', sleep: 2, pain: false, note: 'gut' }, { date: '2026-12-06', sleep: 4, pain: true, note: 'Wade' }];
  S.setDoc('checkins', { items });
  assert.deepEqual(S.getDoc('checkins'), { items });
  const content = '## Plan\n\n- Mo: locker\n- Di: **Intervalle**\n\n> Zitat\n\nEnde';
  const chat = { active: 'b', chats: [
    { id: 'a', title: 'Erster', updated: 1, items: [{ role: 'user', content: 'Hallo', t: 1000 }] },
    { id: 'b', title: 'Plan/Fragen?', updated: 2, items: [{ role: 'user', content: 'Wie?', t: 2000 }, { role: 'assistant', content, t: 3000, sources: ['Leistung.md › Zonen'] }] }] };
  S.setDoc('chat', chat);
  const back = S.getDoc('chat');
  assert.equal(back.active, 'b');
  assert.deepEqual(back.chats.find((c: any) => c.id === 'b'), chat.chats[1]);
  S.setDoc('chat', { active: 'a', chats: [chat.chats[0]] });
  assert.equal(fs.readdirSync(S.vaultPath('Coach')).length, 1);
}));

test('activities: 500 round trip, renamed note not duplicated, cached read', inUser('a', () => {
  const acts = Array.from({ length: 500 }, (_, i) => ({ date: E.isoDate(E.addDays(E.parseDate('2026-01-01'), Math.floor(i / 2))), sport: 'run', distance: 10000 + i,
    duration: 3000 + i, hr: 150, maxHr: 170, race: i === 7, name: `Lauf ${i}`, source: 'garmin', start: `2026-x-${String(i).padStart(3, '0')}` }));
  const rows = acts.map(E.packAct);
  S.setDoc('acts-2026', { rows });
  assert.deepEqual(S.getDoc('acts-index'), { years: ['2026'] });
  assert.deepEqual(S.getDoc('acts-2026').rows.length, 500);
  assert.deepEqual(new Set(S.getDoc('acts-2026').rows.map((r: any) => JSON.stringify(r))), new Set(rows.map((r: any) => JSON.stringify(r))));
  const dir = S.vaultPath('Training', '2026'); const first = fs.readdirSync(dir)[0];
  fs.renameSync(path.join(dir, first), path.join(dir, 'Mein Lieblingslauf.md'));
  S.setDoc('acts-2026', { rows });
  assert.equal(fs.readdirSync(dir).length, 500);
  assert.ok(fs.existsSync(path.join(dir, 'Mein Lieblingslauf.md')));
  const orig = fs.readFileSync; let reads = 0;
  (fs as any).readFileSync = (...a: any[]) => { reads++; return (orig as any)(...a); };
  try { S.getDoc('acts-2026'); } finally { (fs as any).readFileSync = orig; }
  assert.equal(reads, 0);
}));

test('import (mergeAndStore) creates activity notes', async () => {
  const { mergeAndStore, loadActivities } = await import('../lib/activities');
  S.runAs('imp', () => {
    const a = { date: '2026-12-01', sport: 'run', distance: 8000, duration: 2400, hr: 140, maxHr: 160, race: false, name: 'Morgenlauf', source: 'fit', start: '2026-12-01T07:00:00' };
    assert.equal(mergeAndStore([a as any]), 1);
    assert.equal(mergeAndStore([a as any]), 0);
    assert.deepEqual(fs.readdirSync(S.vaultPath('Training', '2026')), ['2026-12-01 Morgenlauf 8 km.md']);
    assert.equal(loadActivities()[0].name, 'Morgenlauf');
  });
});
