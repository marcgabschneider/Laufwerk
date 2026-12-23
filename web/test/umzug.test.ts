import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { gunzipSync, gzipSync } from 'zlib';
import './tmpdata';
import * as S from '../lib/store';
import { exportAll, importAll } from '../lib/umzug';
import { mergeAndStore, loadActivities } from '../lib/activities';
import { intervalsUploadPreview } from '../lib/intervals';
import E from '../lib/engine';

const day = (n: number) => E.isoDate(E.addDays(E.isoDate(new Date()), n)), unit = (n: number, title: string) => ({ date: day(n), dow: E.dowMon(day(n)), type: 'easy', title, dsl: 'RUN 10km @5:30/km', notes: '' });
const NAMES = ['profile', 'einheiten', 'checkins', 'chat', 'acts-2026'];

test('everything moves to another device exactly, without credentials', async () => {
  const data = S.runAs('a', () => {
    S.setDoc('profile', { profile: { name: 'Lea', maxHR: 190, efforts: [{ distance: 5000, time: 1300, date: '2026-05-01', source: 'manual' }] } });
    S.setDoc('einheiten', { days: [unit(1, 'Locker'), unit(3, 'Lang')] });
    S.setDoc('checkins', { items: [{ date: '2026-09-21', sleep: 4, fatigue: 2, soreness: 2, stress: 2, motivation: 5 }] });
    S.setDoc('chat', { active: 'c1', chats: [{ id: 'c1', title: 'Frage', created: 1, updated: 2, items: [{ role: 'user', content: 'Wie war’s?', t: 1 }] }] });
    mergeAndStore([{ date: '2026-09-20', start: '2026-09-20T05:00:12.000Z', sport: 'run', name: 'Lauf: "früh"/spät', distance: 12050, duration: 3730, hr: 148, maxHr: 165, race: false, source: 'csv' }]);
    S.writeJson('intervals.json', { athleteId: '0', key: 'GEHEIMERSCHLUESSEL' }); S.writeJson('sync/intervals.json', { lastSync: 'x', uploaded: { [day(1)]: { hash: 'abc' } } });
    return exportAll();
  });
  assert.doesNotMatch(gunzipSync(data).toString(), /GEHEIMERSCHLUESSEL/);
  await S.runAs('b', async () => {
    S.setDoc('profile', { profile: { name: 'Alt' } }); S.setDoc('einheiten', { days: [unit(2, 'Weg damit')] });
    assert.equal((await importAll(data)).oldWorkoutsLeft, false);
  });
  const docs = (u: string) => S.runAs(u, () => NAMES.map(S.getDoc)); assert.deepEqual(docs('b'), docs('a')); assert.ok(docs('b').every(Boolean));
  S.runAs('b', () => {
    assert.equal(loadActivities().length, 1); assert.equal(intervalsUploadPreview().create, 2, 'sent again, under the same mark');
    assert.equal(S.readJson('sync/intervals.json').sender, 'a');
    assert.ok(fs.existsSync(S.dataPath('sicherung-umzug', 'Profil.md')), 'the former state is kept');
  });
  // and back again
  const back = S.runAs('b', () => { S.setDoc('einheiten', { days: [unit(3, 'Lang')] }); return exportAll(); });
  await S.runAs('a', () => importAll(back)); assert.deepEqual(docs('a'), docs('b'));
  S.runAs('a', () => { assert.equal(intervalsUploadPreview().remove, 1, 'the day dropped on the other device leaves the calendar'); assert.equal(S.readJson('intervals.json').key, 'GEHEIMERSCHLUESSEL', 'own connection stays'); });
});

test('foreign or manipulated files change nothing', async () => {
  const pack = (o: any) => gzipSync(JSON.stringify({ format: 'laufwerk-umzug', version: 1, files: { 'Profil.md': 'x' }, sent: { sender: 'a', days: [] }, ...o }));
  await S.runAs('a', async () => {
    const before = S.getDoc('profile');
    for (const f of ['../b/Profil.md', '/etc/x.md', 'C:/x.md', 'a\\b.md', '.laufwerk/x.md', 'x/../y.md', 'intervals.json', 'a//b.md']) await assert.rejects(importAll(pack({ files: { [f]: 'x' } })), /unerwartete/, f);
    await assert.rejects(importAll(pack({ version: 2 })), /neueren/); await assert.rejects(importAll(pack({ sent: { sender: '../x', days: [] } })), /unvollständig/); await assert.rejects(importAll(Buffer.from('GPX')), /keine Umzugsdatei/);
    assert.deepEqual(S.getDoc('profile'), before);
  });
});
