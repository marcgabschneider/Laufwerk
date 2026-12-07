import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import './tmpdata';
import * as S from '../lib/store';
import { migrateLegacy } from '../lib/migrate';

test('legacy JSON moves into users/local, verified, backup kept; second start changes nothing', () => {
  const root = S.DATA_DIR;
  const w = (f: string, d: any) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), JSON.stringify(d)); };
  const docs: Record<string, any> = {
    'profile.json': { profile: { maxHR: 190, efforts: [], history: [{ kind: 'race', date: '2026-04-01', distance: 21097, time: 5400 }] }, isDemo: false, updatedAt: '2026-12-01T10:00:00Z' },
    'plan.json': { plan: { id: 'p1', goal: { name: 'HM', distance: 21097, raceDate: '2027-03-01' }, rpPace: 255, aiSummary: 'Zeile 1\nZeile 2: mit Doppelpunkt', skeleton: { phases: [{ name: 'Aufbau', weeks: 2 }] },
      weeks: [{ index: 1, start: '2026-12-07', phaseLabel: 'Aufbau', down: false, days: [{ date: '2026-12-08', dow: 1, type: 'int', title: 'Intervalle', dsl: 'RUN 6x800m @3:50', notes: '', estKm: 10.5, error: null }] }] } },
    'checkins.json': { items: [{ date: '2026-12-05', sleep: 3, fatigue: 2, soreness: 1, stress: 2, motivation: 5, pain: false, rhr: 48, note: '08' }] },
    'chat.json': { active: 'c1', chats: [{ id: 'c1', title: 'Frage', created: 1, updated: 2, items: [{ role: 'user', content: 'Hallo?', t: 1000 }, { role: 'assistant', content: '## Antwort\n\n- a\n- b', t: 2000, sources: ['form.md'] }] }] },
    'vorlage.json': { title: 'HM 1:30', source: 'laufszene.de', url: 'https://x', weeks: [{ index: 1, days: [{ dow: 2, title: 'Tempo', dsl: 'RUN 3x10min @T' }] }] },
    'garmin-metrics.json': { vo2max: 55, vo2maxDate: '2026-12-01', fetchedAt: '2026-12-01T08:00:00Z', maxHr: 190 }
  };
  for (const [f, d] of Object.entries(docs)) w(f, d);
  w('activities/2026.json', [{ date: '2026-12-01', start: '2026-12-01T07:00:00Z', sport: 'run', name: 'Lauf', distance: 10000, duration: 3000, hr: 150, maxHr: 170, race: false, source: 'garmin' }]);
  w('sync/garmin.json', { uploaded: {} });
  w('vorlagen-cache/a.json', { url: 'x' });
  w('knowledge/form.md', 'alt');

  migrateLegacy(root);
  const backup = fs.readdirSync(root).find(n => n.startsWith('sicherung-'))!;
  assert.ok(backup, 'backup folder');
  assert.ok(fs.existsSync(path.join(root, backup, 'plan.json')));
  assert.ok(!fs.existsSync(path.join(root, 'plan.json')));
  S.runAs('local', () => {
    assert.deepEqual(S.getDoc('plan'), docs['plan.json']);
    assert.deepEqual(S.getDoc('chat'), docs['chat.json']);
    assert.equal(S.getDoc('acts-2026').rows.length, 1);
    assert.ok(fs.existsSync(S.vaultPath('.laufwerk', 'sync', 'garmin.json')));
    assert.ok(fs.existsSync(S.vaultPath('Historie.md')));
  });
  assert.ok(fs.existsSync(S.sharedPath('vorlagen-cache', 'a.json')));
  const before = fs.readdirSync(root).sort();
  migrateLegacy(root);
  assert.deepEqual(fs.readdirSync(root).sort(), before);
});
