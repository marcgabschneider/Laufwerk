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

test('best-time suggestions: fastest run per standard distance, accepted and rejected ones are not shown again', () => {
  const r = (start, km, sec) => ({ date: start.slice(0, 10), start, sport: 'run', distance: km * 1000, duration: sec });
  const acts = [r('2026-11-08T08:00:00Z', 10.05, 2474), r('2026-12-06T08:00:00Z', 10.1, 2256), r('2026-12-01T08:00:00Z', 8.1, 2452), r('2026-09-27T07:00:00Z', 42.6, 10973)];
  const c = E.pbCandidates(acts, [], []);
  assert.deepEqual(c.map(x => [x.distance, x.time]), [[10000, 2256], [42195, 10973]]);
  // accepted with an adjusted time: the same run is not suggested again
  assert.equal(E.pbCandidates(acts, [{ distance: 10000, time: 2270, act: c[0].act }], []).filter(x => x.distance === 10000).length, 0);
  // rejected: the next slower 10 km run is not suggested either, only a faster one would be
  assert.equal(E.pbCandidates(acts, [], [{ distance: 10000, time: 2256, act: c[0].act }]).filter(x => x.distance === 10000).length, 0);
  assert.equal(E.pbCandidates(acts.concat(r('2026-12-20T08:00:00Z', 10.0, 2200)), [], [{ distance: 10000, time: 2256, act: c[0].act }])[0].time, 2200);
  // own best times replace the automatic estimate
  assert.deepEqual(E.computeState(acts, { efforts: [{ distance: 10000, time: 2256, source: 'pb' }] }, '2026-12-07').efforts.map(e => e.time), [2256]);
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

test('template catalog picks the plan with the closest goal time', () => {
  assert.equal(E.TEMPLATE_CATALOG.length, 22);
  assert.match(E.pickTemplate(21097.5, 87 * 60).url, /halbmarathon-in-125-std/); // HM 1:27 -> 1:25
  assert.match(E.pickTemplate(10000, 41 * 60 + 10).url, /10-km-in-42-min/);        // prediction 41:10 -> 42 min
  assert.equal(E.pickTemplate(5000, 20 * 60), null);                              // not in the catalog
});

test('template check: valid, gaps, bad notation, implausible prerequisites', () => {
  const day = dsl => ({ dow: 1, title: 'x', dsl });
  const ok = { weeks: [{ index: 1, days: [day('RUN 18km 4:35')] }, { index: 2, days: [day('8x(1000m 3:35, 3min Z1)')] }],
    prerequisites: { raceDistance: 10000, raceTime: 2280, weeklyKmMin: 80, weeklyKmMax: 90, sessionsPerWeek: 6 } };
  assert.equal(E.validateTemplate(ok), null);
  assert.match(E.validateTemplate({ weeks: [ok.weeks[1]] }), /lückenlos/);
  assert.match(E.validateTemplate({ weeks: [{ index: 1, days: [day('18 km locker')] }] }), /Woche 1/);
  assert.match(E.validateTemplate({ ...ok, prerequisites: { raceDistance: 10000, raceTime: 38 } }), /Wettkampfzeit/);
  assert.match(E.validateTemplate(null), /ohne Wochen/);
});

test('prerequisites: met performance, missed volume with need and have', () => {
  const state = { perf: { cs: 4.44, dPrime: 151 }, efforts: [{ distance: 10000, time: 2214, source: 'garmin' }], metrics: { kmWeekAvg4: 40, kmWeekAvg12: 45 } };
  const pre = { raceDistance: 10000, raceTime: 38 * 60, weeklyKmMin: 80, weeklyKmMax: 90, sessionsPerWeek: 6 };
  assert.deepEqual(E.checkPrerequisites(pre, state, { daysPerWeek: 6 }), [{ what: 'Wochenumfang', need: '80–90 km/Woche', have: '45 km/Woche' }]);
  assert.equal(E.checkPrerequisites(pre, state, { daysPerWeek: 4 }).length, 2);
  assert.deepEqual(E.checkPrerequisites({ raceDistance: 10000, raceTime: 2100 }, state, {}).map(x => x.have), ['Prognose 36:54']);
});

test('template week mapping: build-up when longer, later entry when shorter', () => {
  assert.deepEqual(E.templateWeekMap(16, 12), { buildWeeks: 4, fromWeek: 1 });
  assert.deepEqual(E.templateWeekMap(3, 12), { buildWeeks: 0, fromWeek: 10 });
  assert.deepEqual(E.templateWeekMap(12, 12), { buildWeeks: 0, fromWeek: 1 });
});
