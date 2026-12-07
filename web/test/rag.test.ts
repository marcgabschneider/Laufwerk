import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

test('knowledge + retrieval pins core docs and finds older weeks', async () => {
  process.env.LAUFWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  delete process.env.EMBEDDING_MODEL;
  const { mergeAndStore } = await import('../lib/activities');
  const { setDoc, runAs } = await import('../lib/store');
  await runAs('t', async () => {
  const { retrieve } = await import('../lib/rag');
  const E = (await import('../lib/engine')).default;
  const today = E.isoDate(new Date());
  // 12 weeks of synthetic runs: easy runs, a weekly 10 km tempo run and a marathon 10 days ago
  const activities: any[] = [];
  for (let d = 84; d >= 1; d--) {
    const date = E.isoDate(E.addDays(today, -d));
    const start = new Date(date + 'T07:00:00Z').toISOString();
    if (d === 10) activities.push({ date, start, sport: 'run', name: 'Marathon', distance: 42195, duration: 11400, hr: 165, maxHr: 182, race: true, source: 'test' });
    else if (d % 7 === 3) activities.push({ date, start, sport: 'run', name: 'Tempo', distance: 10000, duration: 2460, hr: 162, maxHr: 175, race: false, source: 'test' });
    else if (d % 2 === 0) activities.push({ date, start, sport: 'run', name: 'Locker', distance: 9000, duration: 3060, hr: 138, maxHr: 150, race: false, source: 'test' });
  }
  setDoc('checkins', { items: [{ date: today, sleep: 2, fatigue: 5, soreness: 4, stress: 3, motivation: 2, pain: false, note: 'Wade zieht' }] });
  mergeAndStore(activities);
  const r = await retrieve('Wie lief der Marathon? Wade zieht', 'coach');
  assert.ok(r.sources.includes('Leistung.md') && r.sources.includes('Belastung.md'));
  assert.match(r.context, /Wade zieht/);
  assert.match(r.context, /LT2 \(anaerobe Schwelle\)/);
  assert.match(r.context, /Trainings der letzten 7 Tage/);
  assert.ok(r.sources.some(s => s.startsWith('Training/Wochen/') || s.startsWith('Wettkämpfe/')), 'race week retrieved');
  assert.equal(r.retrieval, 'bm25');

  // a plan from a template: the coach always sees the template weeks matching now
  const mon = E.addDays(E.parseDate(today), -E.dowMon(today));
  const weeks = [0, 1, 2].map(i => ({ index: i + 1, start: E.isoDate(E.addDays(mon, (i - 1) * 7)), phaseLabel: 'Aufbau', days: [] }));
  setDoc('plan', { plan: { goal: { name: '10 km', distance: 10000, raceDate: weeks[2].start }, rpPace: 216, skeleton: { phases: [] }, weeks } });
  setDoc('vorlage', { title: '10 km in 36 min', source: 'laufszene.de', url: 'https://www.laufszene.de/x', fetchedAt: today, prerequisites: { weeklyKmMin: 80 },
    weeks: [1, 2, 3].map(i => ({ index: i, days: [{ dow: 2, title: 'Intervalle V' + i, dsl: '8x(1000m 3:35, 3min Z1)' }] })) });
  const { rebuildKnowledge } = await import('../lib/knowledge');
  rebuildKnowledge();
  const c = (await retrieve('Ersetze die Intervalle am Mittwoch', 'coach')).context;
  assert.match(c, /10 km in 36 min \(laufszene\.de/);
  assert.match(c, /Intervalle V2: 8x\(1000m 3:35/, 'current plan week 2 = template week 2');
  assert.doesNotMatch(c, /Intervalle V1/);
});
});
