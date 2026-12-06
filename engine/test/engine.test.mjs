import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../runengine.js');
const TODAY = '2026-09-28';

test('critical speed from two efforts', () => {
  const p = E.fitCriticalSpeed([{ distance: 5000, time: 1110 }, { distance: 10000, time: 2310 }]);
  assert.ok(Math.abs(p.cs - 5000 / 1200) < 0.01);
  assert.ok(Math.abs(p.dPrime - 375) < 1);
});

test('zones are ordered and anchored', () => {
  const perf = { cs: 4.3, dPrime: 200 };
  const z = E.computeZones({ maxHR: 190 }, perf, 60, null);
  for (let i = 1; i < 6; i++) assert.ok(z.zones[i].speedLow >= z.zones[i - 1].speedLow);
  assert.equal(z.zones[4].speedLow, perf.cs);
  // more volume -> LT1 closer to CS
  const lo = E.computeZones({}, perf, 20, null).anchors.lt1Fraction, hi = E.computeZones({}, perf, 100, null).anchors.lt1Fraction;
  assert.ok(hi > lo);
});

test('DSL parse / estimate', () => {
  assert.equal(E.validateDsl('WU 15min Z2; 5x(1000m Z5, 2min Z1); CD 10min Z1'), null);
  assert.ok(E.validateDsl('WU 15 Z2'));
  const w = E.parseWorkout('5x(1000m Z5, 2min Z1)');
  assert.equal(w[0].steps[1].intensity, 'recovery');
});

test('FIT workout has valid CRC and structure', () => {
  const zones = E.computeZones({}, { cs: 4.3, dPrime: 200 }, 60, null);
  const f = E.encodeFitWorkout({ title: 'Test', dsl: 'WU 10min Z2; 3x(1000m Z5, 2min Z1); CD 5min Z1' }, zones, 250);
  assert.equal(E.fitCrc(f, 0, f.length), 0, 'file CRC over data+crc must be 0');
  const d = E.decodeFitActivity(f);
  assert.equal(d.kind, 'workout');
  assert.equal(d.steps.length, 5); // warmup, 2 inner, repeat, cooldown
});

test('zip roundtrip structure', () => {
  const z = E.zip([{ name: 'a.txt', data: 'hallo' }]);
  assert.equal(z[0], 0x50); assert.equal(z[1], 0x4b);
});

test('readiness', () => {
  const r = E.readiness({ sleep: 1, fatigue: 5, soreness: 5, stress: 5, motivation: 1, pain: false }, { tsb: -35, acwr: 1.6 });
  assert.equal(r.level, 'rest');
  assert.equal(E.readiness({ sleep: 5, fatigue: 1, soreness: 1, stress: 1, motivation: 5 }, { tsb: 5, acwr: 1 }).level, 'go');
});

test('easy runs do not count as best efforts', () => {
  const today = '2026-09-28';
  const acts = [
    { date: '2026-09-01', sport: 'run', distance: 5000, duration: 1110, name: 'parkrun' },
    { date: '2026-09-20', sport: 'run', distance: 3300, duration: 1020, name: 'locker' },
    { date: '2026-09-10', sport: 'run', distance: 10000, duration: 2330, name: '10k' }
  ];
  const ef = E.bestEffortsFromActivities(acts, today);
  assert.ok(!ef.some(e => e.distance === 3300));
  assert.equal(ef.length, 2);
});

test('a single fast outlier does not change the estimate, a confirmed trend does', () => {
  const today = '2026-09-28';
  const base = [
    { date: '2026-08-20', sport: 'run', distance: 10000, duration: 2700, name: '10k' },
    { date: '2026-09-05', sport: 'run', distance: 5000, duration: 1300, name: '5k' }
  ];
  const outlier = { date: '2026-09-25', sport: 'run', distance: 10000, duration: 2400, name: 'GPS-Ausreißer' };
  const cs = acts => E.fitCriticalSpeed(E.bestEffortsFromActivities(acts, today)).cs;
  assert.equal(cs(base.concat(outlier)), cs(base));
  const confirm = { date: '2026-09-27', sport: 'run', distance: 8000, duration: 1900, name: 'Tempo' };
  assert.ok(cs(base.concat(outlier, confirm)) > cs(base) * 1.05);
  const race = Object.assign({}, outlier, { race: true });
  assert.ok(cs(base.concat(race)) > cs(base));
});

test('the same run from two sources is stored once, two runs on one day stay two', () => {
  const garmin = { date: '2026-09-20', start: '2026-09-20T05:00:00.000Z', sport: 'run', distance: 10099, duration: 2939, source: 'garmin' };
  const strava = { date: '2026-09-20', start: '2026-09-20T05:00:00.000Z', sport: 'run', distance: 10101, duration: 2941, source: 'strava-csv' };
  assert.equal(E.mergeActivities([garmin], [strava]).added, 0);
  const evening = Object.assign({}, garmin, { start: '2026-09-20T17:00:00.000Z' });
  assert.equal(E.mergeActivities([garmin], [evening]).added, 1);
});

test('Garmin values replace the own estimates', () => {
  const garmin = { vo2max: 60.2, ltSpeed: 4.2778, ltHr: 187, maxHr: 205, restHr: 46, hrZoneFloors: [102, 137, 164, 179, 189],
    predictions: { 5000: 1090, 10000: 2214, '21097.5': 5081, 42195: 10984 }, predictionsDate: '2026-12-06' };
  const acts = [{ date: '2026-09-20', sport: 'run', distance: 10000, duration: 2700, hr: 150 }];
  const s = E.computeState(acts, { maxHR: 190, lthr: 160, efforts: [{ distance: 5000, time: 1500, source: 'manual' }] }, TODAY, garmin);
  assert.equal(s.vdot, 60.2);
  assert.equal(s.vo2Source, 'garmin');
  assert.deepEqual(s.predictions.map(p => p.time), [1090, 2214, 5081, 10984]);
  assert.equal(Math.round(s.zones.anchors.lt2Pace), Math.round(1000 / 4.2778)); // 3:54/km
  assert.equal(s.zones.anchors.lthr, 187);
  assert.deepEqual([s.zones.zones[0].hrLow, s.zones.zones[4].hrHigh, s.zones.zones[5].hrLow], [102, 205, null]);
  assert.ok(Math.abs(1000 / s.perf.cs - 225) < 2); // CS from the 5k/10k predictions ≈ 3:45/km
  assert.equal(E.computeState(acts, {}, TODAY).vo2Source, 'vdot'); // without Garmin: own estimates
});
