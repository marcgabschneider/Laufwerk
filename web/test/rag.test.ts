import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

test('knowledge + retrieval pins core docs and finds older weeks', async () => {
  process.env.LAUFWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  delete process.env.EMBEDDING_MODEL;
  const { mergeAndStore } = await import('../lib/activities');
  const { setDoc } = await import('../lib/store');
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
  assert.ok(r.sources.includes('form.md') && r.sources.includes('checkin.md') && r.sources.includes('belastung.md'));
  assert.match(r.context, /Wade zieht/);
  assert.match(r.context, /LT2 \(anaerobe Schwelle\)/);
  assert.match(r.context, /Trainings der letzten 7 Tage/);
  assert.ok(r.sources.some(s => s.startsWith('training/')), 'race week retrieved');
  assert.equal(r.retrieval, 'bm25');
});
