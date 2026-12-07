import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

test('Garmin upload replaces changed days, removes dropped days, keeps unchanged ones', async () => {
  process.env.LAUFWERK_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  const { setDoc, writeJson, runAs } = await import('../lib/store');
  await runAs('t', async () => {
  const { garminUploadPreview } = await import('../lib/garmin');
  const E = (await import('../lib/engine')).default;
  const day = (n: number) => E.isoDate(E.addDays(new Date(), n));
  const plan = (days: any[]) => setDoc('plan', { plan: { rpPace: 300, weeks: [{ days }] } });
  const easy = (n: number, title = 'Locker') => ({ date: day(n), title, dsl: 'RUN 40min Z2' });

  plan([easy(1), easy(2), easy(3)]);
  const first = garminUploadPreview() as any;
  assert.equal(first.create, 3);
  writeJson('sync/garmin.json', { uploaded: Object.fromEntries(first._create.map((c: any, i: number) => [c.date, { workout_id: 100 + i, hash: c.hash }])) });

  plan([easy(1), easy(2, 'Locker länger')]); // day 2 edited, day 3 now a rest day
  const p = garminUploadPreview() as any;
  assert.equal(p.unchanged, 1);
  assert.deepEqual(p._create.map((c: any) => c.date), [day(2)]);
  assert.deepEqual(p._remove.map((r: any) => r.workout_id).sort(), [101, 102]);
});
});
