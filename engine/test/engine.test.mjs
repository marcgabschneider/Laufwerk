import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../runengine.js');
const volumes = fs.readFileSync(new URL('../../web/prompts/umfang.md', import.meta.url), 'utf8');
E.useVolumes(volumes);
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

test('a corrected run from Intervals.icu replaces the stored values, an unchanged one does not count', () => {
  const a = { date: '2026-09-20', start: '2026-09-20T05:00:00.000Z', sport: 'run', name: 'Lauf', distance: 10099, duration: 2939, source: 'intervals' };
  const r = E.mergeActivities([a], [Object.assign({}, a, { name: 'Stadtlauf', race: true })]);
  assert.deepEqual([r.added, r.updated, r.activities.length, r.activities[0].name, r.activities[0].race], [0, 1, 1, 'Stadtlauf', true]);
  assert.equal(E.mergeActivities([a], [Object.assign({}, a)]).updated, 0);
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
  // one threshold pace: the one the athlete set wins over the watch and moves all zones
  const at = lt2Pace => E.computeState(acts, { lt2Pace }, TODAY, garmin).zones, slow = at(260), quick = at(240);
  assert.equal(Math.round(slow.anchors.lt2Pace), 260);
  slow.zones.forEach((z, i) => assert.ok(z.paceFast > quick.zones[i].paceFast, z.id));
  assert.ok(slow.zones[3].paceFast < 260 && slow.zones[3].paceSlow > 260, 'the threshold lies in Z4');
  assert.equal(E.computeState(acts, {}, TODAY).vo2Source, 'vdot'); // without Garmin: own estimates
});

test('template week mapping: build-up when longer, later entry when shorter', () => {
  assert.deepEqual(E.templateWeekMap(16, 12), { buildWeeks: 4, fromWeek: 1 });
  assert.deepEqual(E.templateWeekMap(3, 12), { buildWeeks: 0, fromWeek: 10 });
  assert.deepEqual(E.templateWeekMap(12, 12), { buildWeeks: 0, fromWeek: 1 });
});

test('race times: h:mm for long distances, mm:ss for short ones', () => {
  assert.equal(E.parseRaceTime('2:55', 42195), 2 * 3600 + 55 * 60);
  assert.equal(E.parseRaceTime('1:25', 21097.5), 3600 + 25 * 60);
  assert.equal(E.parseRaceTime('38:00', 10000), 38 * 60);
  assert.equal(E.parseRaceTime('19:30', 5000), 19 * 60 + 30);
  assert.equal(E.parseRaceTime('2:55:00', 42195), 2 * 3600 + 55 * 60);
});

test('training base: full weeks only, half of the old level after a long break, null without runs', () => {
  const run = (date, km) => ({ sport: 'run', date, distance: km * 1000, duration: km * 300 });
  const weeks = (from, n, km) => Array.from({ length: n }, (_, i) => run(E.isoDate(E.addDays(from, i * 7)), km));
  const b = E.trainingBase([...weeks('2026-11-24', 4, 20), run('2026-12-22', 3)], '2026-12-22');
  assert.deepEqual([b.weekKm, b.provenKm, b.longestKm], [20, 20, 20]);
  const pause = E.trainingBase(weeks('2026-08-04', 8, 30), '2026-12-22');
  assert.deepEqual([pause.weekKm, pause.longestKm, pause.runs.length], [15, 15, 0]);
  assert.equal(E.trainingBase([], '2026-12-22'), null);
});

test('no run under the minimum: easy runs get longer, short intervals get warm-up and cool-down', () => {
  const kmOf = dsl => E.estimateWorkout(dsl, null, 242).distanceM / 1000;
  assert.equal(E.fillShort('6x(300m 3:07, 1min Z1)', 8, false, kmOf), 'WU 3km Z2; 6x(300m 3:07, 1min Z1); CD 3km Z1');
  assert.equal(E.fillShort('RUN 30min Z2', 8, true, kmOf), 'RUN 8km Z2');
});

test('training base: not only the last 4 weeks count', () => {
  const run = (date, km) => ({ sport: 'run', date, distance: km * 1000, duration: km * 300 });
  const weeks = (from, n, km) => Array.from({ length: n }, (_, i) => run(E.isoDate(E.addDays(from, i * 7)), km));
  const b = E.trainingBase([...weeks('2026-09-29', 8, 60), ...weeks('2026-11-24', 4, 25)], '2026-12-22');
  assert.equal(b.provenKm, 60); assert.ok(b.weekKm > 45 && b.weekKm < 50, String(b.weekKm)); // mean of 12 weeks, not 25
});

test('volume table: 16 weeks for every target time, +10 % in a block, every 4th week -25 %, one peak, then less', () => {
  const rows = [...volumes.matchAll(/^\| (\d+:\d\d) \|(.*)\|$/gm)].map(m => ({ time: m[1], km: m[2].split('|').map(Number) })), marathon = rows.slice(0, 19);
  assert.deepEqual(marathon.map(r => r.time), Array.from({ length: 19 }, (_, i) => `${2 + Math.floor((30 + i * 5) / 60)}:${String((30 + i * 5) % 60).padStart(2, '0')}`));
  for (const { time, km } of rows) {
    const near = (a, b) => assert.ok(Math.abs(a - b) <= 1.2, `${time}: ${km}`);
    assert.equal(km.length, 16); assert.ok(km.every(k => k > 0)); assert.equal(km.indexOf(Math.max(...km)), 10); assert.equal(km.filter(k => k === km[10]).length, 1);
    [1, 2, 5, 6, 9, 10].forEach(i => near(km[i], km[i - 1] * 1.1)); [3, 7, 11].forEach(i => near(km[i], km[i - 1] * 0.75)); [4, 8].forEach(i => assert.equal(km[i], km[i - 2]));
    assert.ok(km[12] > km[13] && km[13] > km[14] && km[14] > km[15], `${time}: ${km}`);
  }
  marathon.slice(1).forEach((r, i) => assert.ok(r.km[10] < marathon[i].km[10], r.time)); // slower target, less volume
});

test('volume by target time: rows as written, between them the mean, outside their ends, other distances by the nearest one', () => {
  assert.deepEqual(E.volumeRow(42195, 170 * 60), [63, 70, 76, 57, 76, 84, 93, 69, 93, 102, 112, 84, 106, 90, 67, 34]);
  assert.equal(E.volumeRow(42195, 172.5 * 60)[10], 107);
  assert.equal(E.volumeRow(42195, 120 * 60)[10], 140); assert.equal(E.volumeRow(5000, 45 * 60)[10], 25);
  const p = E.volumeRow(15000, 60 * 60)[10]; assert.ok(p > 70 && p < 105, String(p));
});

test('volume frame: counted back from the race, high from the start; only more than 16 weeks lead in', () => {
  const goal = { distance: 42195, targetTime: 170 * 60 }, row = E.volumeRow(goal.distance, goal.targetTime), km = f => f.map(w => w.km), at = (f, k) => f.map((w, i) => w[k] ? i : -1).filter(i => i >= 0);
  const f = E.volumeFrame(goal, 16, 30);
  assert.deepEqual(km(f), row); assert.deepEqual(at(f, 'relief'), [3, 7, 11]); assert.deepEqual(at(f, 'taper'), [13, 14]); assert.deepEqual(at(f, 'race'), [15]);
  assert.deepEqual(km(E.volumeFrame(goal, 10, 30)), row.slice(6));
  const long = E.volumeFrame(goal, 24, 40), lead = long.slice(0, 8);
  assert.deepEqual(km(long).slice(8), row); assert.deepEqual(at(lead, 'relief'), [3, 7]);
  const up = lead.filter(w => !w.relief).map(w => w.km); assert.ok(up[0] > 40 && up[5] < 63 && up.every((k, i) => !i || k > up[i - 1]), String(up));
  assert.ok(km(E.volumeFrame(goal, 20, 90)).slice(0, 3).every(k => k === 63), 'who runs more already does not need to be led there');
  for (let n = 1; n <= 30; n++) for (const distance of [5000, 21097.5, 42195]) for (const now of [null, 5, 60]) { const x = E.volumeFrame({ distance, targetTime: distance / 4 }, n, now); assert.equal(x.length, n); assert.ok(x[n - 1].race && x.every(w => w.km > 0), `${n} weeks`); }
});

test('ambitious goals and a high start are recognised with their reasons', () => {
  const m = min => ({ distance: 42195, targetTime: min * 60 });
  const hard = E.goalCheck(m(175), 200 * 60, 40, 8); assert.ok(hard.fast && hard.jump && hard.hard);
  const jump = E.goalCheck(m(170), 172 * 60, 35, 16); assert.ok(!jump.fast && jump.jump && jump.startKm === 63);
  assert.equal(E.goalCheck(m(170), 172 * 60, 60, 16).hard, false); assert.equal(E.goalCheck(m(170), 172 * 60, 35, 26).hard, false); // time to be led there
  for (const n of [17, 18, 19]) assert.ok(E.goalCheck(m(170), 172 * 60, 40, n).jump, `${n} weeks: the short lead-in does not hide the jump`);
  assert.equal(E.goalCheck(m(170), 172 * 60, 60, 17).jump, false);
  assert.equal(E.goalCheck(m(170), null, null, 16).jump, true); assert.equal(E.goalCheck({ distance: 5000, targetTime: 30 * 60 }, null, null, 16).hard, false); // nothing known
});

test('week to its target: easy and long runs change, sessions with pace stay', () => {
  const kmOf = dsl => E.estimateWorkout(dsl, null, 242).distanceM / 1000;
  const mk = () => [['easy', 'RUN 10km Z2'], ['quality', 'WU 3km Z2; 5x(1000m Z5, 2min Z1); CD 2km Z1'], ['easy', 'RUN 12km Z2; 6x(20s Z6, 1min Z1)'], ['long', 'RUN 25km Z2']].map(([type, dsl]) => ({ type, dsl }));
  const sum = d => d.reduce((s, x) => s + kmOf(x.dsl), 0);
  for (const p of [1.1, 0.85]) {
    const d = mk(), want = sum(d) * p, got = E.fitWeek(d, want, kmOf, 8);
    assert.ok(Math.abs(got - want) <= 0.6 && Math.abs(got - sum(d)) < 0.1, `${want} ${got}`);
    assert.equal(d[1].dsl, mk()[1].dsl); assert.match(d[2].dsl, /; 6x\(20s Z6, 1min Z1\)$/); d.forEach(x => assert.equal(E.validateDsl(x.dsl), null));
  }
  const far = mk(); assert.ok(E.fitWeek(far, 200, kmOf, 8) < 100, 'what does not fit is not forced');
  const race = [['easy', 'RUN 16km Z2'], ['easy', 'RUN 17km Z2'], ['race', 'WU 2km Z2; 15km 3:55; CD 2km Z1']].map(([type, dsl]) => ({ type, dsl })); assert.ok(Math.abs(E.fitWeek(race, 57, kmOf, 8) - 57) <= 0.6, 'a week with a smaller race and no long run');
  const time = [{ type: 'easy', dsl: 'RUN 60min Z2' }, { type: 'long', dsl: 'RUN 20km Z2' }]; E.fitWeek(time, 32, kmOf, 8); time.forEach(x => assert.equal(E.validateDsl(x.dsl), null));
});

test('short session with warm-up: the warm-up gets longer', () => {
  const kmOf = dsl => E.estimateWorkout(dsl, null, 242).distanceM / 1000;
  const out = E.fillShort('WU 3km Z2; 4x(400m 3:40, 100m Z1); CD 1km Z1', 8, false, kmOf);
  assert.equal(out, 'WU 5km Z2; 4x(400m 3:40, 100m Z1); CD 1km Z1');
  assert.equal(E.fillShort('RUN 9km Z2', 8, true, kmOf), 'RUN 9km Z2');
});

test('rest day: 7 sessions become 6, the km move to easy runs on days with more time', () => {
  const kmOf = dsl => E.estimateWorkout(dsl, null, 242).distanceM / 1000;
  const av = ['much', 'little', 'little', 'little', 'much', 'much', 'much'];
  const mk = (start, list) => list.map(([dow, type, dsl]) => ({ dow, type, dsl, title: 'x', notes: '', date: E.isoDate(E.addDays(start, dow)) }));
  const full = [[0, 'easy', 'RUN 16km Z2'], [1, 'quality', 'RUN 13km Z4'], [2, 'easy', 'RUN 14km Z2; 6x(20s Z6, 1min Z1)'], [3, 'easy', 'RUN 10km Z2'], [4, 'easy', 'RUN 14km Z2'], [5, 'recovery', 'RUN 10km Z1'], [6, 'long', 'RUN 30km Z2']];
  const weeks = [{ index: 1, days: mk('2027-02-15', full) }, { index: 2, days: mk('2027-02-22', full.slice(1)) }];
  const before = weeks[0].days.reduce((s, d) => s + kmOf(d.dsl), 0), second = JSON.stringify(weeks[1]);
  assert.deepEqual(E.ensureRestDay(weeks, av, kmOf), [1]);
  assert.equal(JSON.stringify(weeks[1]), second, 'weeks with a rest day stay');
  const d = Object.fromEntries(weeks[0].days.map(x => [x.dow, x.dsl]));
  assert.equal(d[3], undefined, 'shortest easy run on a day with little time');
  assert.equal(d[4], 'RUN 21km Z2', 'furthest from hard days first, up to 70 % of the long run'); assert.equal(d[0], 'RUN 19km Z2');
  assert.equal(d[5], 'RUN 10km Z1'); assert.equal(d[1], 'RUN 13km Z4');
  assert.ok(Math.abs(weeks[0].days.reduce((s, x) => s + kmOf(x.dsl), 0) - before) < 0.6, 'volume kept');
});

test('half marathon and marathon pace follow from the goal and are written out', () => {
  const m3 = 10800 / 42.195, p = E.racePaces(42195, m3); // marathon in 3:00
  assert.equal(E.fmtPace(p.MT), '4:16'); assert.equal(E.fmtPace(p.HMT), '4:06');
  const dsl = E.expandPaces('WU 3km Z2; 3x(10min HMT, 2min Z1); 20min MT', 42195, m3);
  assert.equal(dsl, 'WU 3km Z2; 3x(10min 4:02-4:09, 2min Z1); 20min RP');
  assert.equal(E.parseWorkout(dsl)[1].steps[0].target.type, 'pace');
  assert.equal(E.expandPaces('2x(15min MT, 1km Z2); 5km HMT', 21097.5, 270), '2x(15min 4:37-4:46, 1km Z2); 5km RP');
  assert.equal(E.expandPaces('RUN 10km Z2; 5km RP', 21097.5, 270), 'RUN 10km Z2; 5km RP');
});
