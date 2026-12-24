import test from 'node:test';
import assert from 'node:assert/strict';
import './tmpdata';
import * as S from '../lib/store';
import * as I from '../lib/intervals';
import E from '../lib/engine';
import { loadActivities } from '../lib/activities';
I.retry.waits = [0, 0, 0];

const KEY_A = 'annaSchluessel1234567', KEY_B = 'benSchluessel12345678';
type Call = { method: string; url: string; auth: string; ua: string; body: any };
let calls: Call[] = [];
let handler: (c: Call) => { status?: number; json?: any; headers?: Record<string, string> } = () => ({ json: {} });
(globalThis as any).fetch = async (url: string, init: any) => {
  const c: Call = { method: init.method, url, auth: Buffer.from(String(init.headers.authorization).slice(6), 'base64').toString(), ua: init.headers['user-agent'], body: init.body ? JSON.parse(init.body) : undefined };
  calls.push(c);
  const r = handler(c);
  return new Response(r.json === undefined ? '' : JSON.stringify(r.json), { status: r.status || 200, headers: r.headers });
};
const keyOf = (c: Call) => c.auth.split(':')[1];
const run = (n: number, date: string, extra: any = {}) => ({ id: 'i' + n, start_date_local: date + 'T07:00:00', start_date: date + 'T06:00:00Z', type: 'Run', name: 'Lauf ' + n, distance: 10000, moving_time: 3000, average_heartrate: 150, max_heartrate: 170, ...extra });
const athlete = { id: 'i1', name: 'Test', icu_api_key: 'GEHEIM', icu_resting_hr: 48, sportSettings: [{ types: ['Run'], lthr: 175, max_hr: 195 }] };

test('connect: key checked, stored per user, never returned, wrong key refused', async () => {
  handler = c => keyOf(c) === KEY_A || keyOf(c) === KEY_B ? { json: athlete } : { status: 401 };
  await S.runAs('anna', async () => {
    assert.deepEqual(await I.intervalsConnect('0', KEY_A), { athlete: 'i1', name: 'Test' });
    const st = I.intervalsLocalStatus();
    assert.equal(st.connected, true);
    assert.ok(!JSON.stringify(st).includes(KEY_A), 'status must not contain the key');
    assert.equal(calls[0].auth, 'API_KEY:' + KEY_A);
    assert.match(calls[0].ua, /Mozilla/);
    assert.match(calls[0].url, /\/athlete\/0$/);
  });
  await S.runAs('ben', async () => {
    assert.equal(I.intervalsConnected(), false, 'Anna\'s key is not Ben\'s');
    await assert.rejects(I.intervalsConnect('0', 'falscherSchluessel99'), (e: any) => e.status === 401 && /lehnt den Zugang ab/.test(e.message));
    assert.equal(I.intervalsConnected(), false, 'nothing stored after a refused key');
    await assert.rejects(I.intervalsConnect('abc', KEY_B), /Athleten-ID/);
    await assert.rejects(I.intervalsConnect('0', 'kurz'), /unerwartetes Format/);
    await I.intervalsConnect('i42', KEY_B);
  });
});

test('errors: key removed from messages, 429 names the wait time', async () => {
  await S.runAs('anna', async () => {
    handler = () => ({ status: 500, json: { error: 'kaputt ' + KEY_A } });
    await assert.rejects(I.icu({ athleteId: '0', key: KEY_A }, 'GET', '/athlete/{id}'), (e: any) => !e.message.includes(KEY_A) && e.message.includes('***'));
    handler = () => ({ status: 429, headers: { 'retry-after': '42' } });
    calls = [];
    await assert.rejects(I.icu({ athleteId: '0', key: KEY_A }, 'GET', '/athlete/{id}'), /in 42 s/);
    assert.equal(calls.length, 1, 'waits longer than 30 s are left to the user');
  });
});

test('reading survives glitches, writing is never repeated', async () => {
  const c = { athleteId: '0', key: KEY_A }; let n = 0;
  const cases: [string, any][] = [['server error', { status: 503, json: 'x' }], ['Cloudflare page', { status: 403, html: '<!DOCTYPE html><title>Just a moment' }], ['cut off', { html: '[{"id":' }], ['rate limit', { status: 429, headers: { 'retry-after': '0.001' } }]];
  const real = (globalThis as any).fetch;
  for (const [name, bad] of cases) {
    n = 0;
    (globalThis as any).fetch = async () => ++n < 3 ? new Response(bad.html ?? JSON.stringify(bad.json ?? ''), { status: bad.status || 200, headers: bad.headers }) : new Response('{"ok":1}');
    assert.deepEqual(await I.icu(c, 'GET', '/x'), { ok: 1 }, name); assert.equal(n, 3, name);
  }
  n = 0; (globalThis as any).fetch = async () => { if (++n < 2) throw new TypeError('fetch failed'); return new Response('[]'); };
  assert.deepEqual(await I.icu(c, 'GET', '/x'), []);
  n = 0; (globalThis as any).fetch = async () => { n++; return new Response('down', { status: 500 }); };
  await assert.rejects(I.icu(c, 'POST', '/x', {}), /500/); assert.equal(n, 1, 'POST');
  n = 0; (globalThis as any).fetch = async () => { n++; return new Response('{"error":"no"}', { status: 403 }); };
  await assert.rejects(I.icu(c, 'GET', '/x'), /API-Schlüssel prüfen/); assert.equal(n, 1, 'a refused key is final');
  (globalThis as any).fetch = real;
});

test('later sync: old runs delivered late arrive, corrections replace the stored values', async () => {
  const today = E.isoDate(new Date()), old = '2019-05-04'; let list: any[] = [run(1, today)];
  handler = c => { const m = /oldest=([\d-]+)&newest=([\d-]+)&fields/.exec(c.url); return /\/activities\?/.test(c.url) ? { json: list.filter(a => a.start_date_local.slice(0, 10) >= m![1] && a.start_date_local.slice(0, 10) <= m![2]) } : { json: /wellness/.test(c.url) ? [] : athlete }; };
  await S.runAs('carl', async () => {
    await I.intervalsConnect('0', KEY_A);
    assert.equal((await I.intervalsDownload()).added, 1);
    list = [run(1, today, { name: 'Stadtlauf', race: true }), run(2, old)];
    const r = await I.intervalsDownload(); assert.deepEqual([r.added, r.updated], [1, 1]);
    const a = loadActivities(); assert.deepEqual(a.map(x => [x.date, x.name, !!x.race]), [[old, 'Lauf 2', false], [today, 'Stadtlauf', true]]);
    assert.deepEqual([(await I.intervalsDownload()).added, (await I.intervalsDownload()).updated], [0, 0]);
  });
});

test('download: own key per user, Strava stubs skipped, no duplicates, partial failure keeps data', async () => {
  const today = E.isoDate(new Date());
  const acts = [run(1, today), run(2, E.isoDate(E.addDays(today, -3))), { id: '3', start_date_local: today + 'T09:00:00', type: 'Run', _note: 'STRAVA activities are not available via the API' }];
  handler = c => /\/activities\?/.test(c.url) ? { json: c.url.includes('newest=' + E.isoDate(E.addDays(today, 1))) ? acts : [] }
    : /\/wellness\?/.test(c.url) ? { json: [{ id: today, vo2max: 57 }] } : { json: athlete };
  calls = [];
  await S.runAs('ben', async () => {
    const r = await I.intervalsDownload();
    assert.deepEqual([r.added, r.total, r.hidden, r.syncError], [2, 2, 1, null]);
    assert.ok(calls.every(c => keyOf(c) === KEY_B), 'only Ben\'s key used');
    assert.ok(calls.some(c => c.url.includes('/athlete/i42/activities')), 'Ben\'s athlete id used');
    const m = S.getDoc('garmin');
    assert.deepEqual([m.source, m.ltHr, m.maxHr, m.restHr, m.vo2max], ['intervals', 175, 195, 48, 57]);
    assert.ok(!JSON.stringify(m).includes('GEHEIM'), 'athlete key field never stored');
    assert.equal((await I.intervalsDownload()).added, 0, 'second sync adds nothing');
    assert.equal(loadActivities().length, 2);
  });
  await S.runAs('anna', async () => {
    let n = 0;
    handler = c => /\/activities\?/.test(c.url) ? (n++ === 0 ? { json: [run(5, today)] } : { status: 500, json: 'down' }) : { json: athlete };
    const r = await I.intervalsDownload();
    assert.equal(r.added, 1);
    assert.match(String(r.syncError), /500/);
    assert.equal(I.intervalsLocalStatus().lastSync, null, 'incomplete sync is retried from the start');
    assert.equal(loadActivities().length, 1, 'what arrived before the failure is kept');
  });
});

test('mapping and splits', () => {
  assert.equal(I.mapIntervalsActivity({ start_date_local: '2026-12-01T07:00:00', type: 'Run' }), null);
  const a = I.mapIntervalsActivity(run(9, '2026-12-01', { race: true, type: 'TrailRun' }))!;
  assert.deepEqual([a.sport, a.start, a.race, a.source], ['run', '2026-12-01T06:00:00.000Z', true, 'intervals']);
  const t = Array.from({ length: 700 }, (_, i) => i);
  const { splits, series } = I.splitsAndSeries({ time: t, distance: t.map(i => i * 4), heartrate: t.map(() => 150), altitude: t.map(i => i / 10) });
  assert.deepEqual(splits.slice(0, 2).map(s => [s.km, s.duration, s.hr]), [[1, 250, 150], [2, 250, 150]]);
  assert.equal(splits[2].partial, true);
  assert.ok(series.length <= 700 && series[0].hr === 150);
  // the way: 200 m east, 100 m north, only the shape leaves the server
  const { pts: way, map } = I.trackShape([...Array(20).fill(53.5), null, ...Array.from({ length: 20 }, (_, i) => 53.5 + i / 19 * 0.0009)], [...Array.from({ length: 20 }, (_, i) => 10 + i / 19 * 0.00302), null, ...Array(20).fill(10.00302)]);
  assert.deepEqual([way[0], way[20], way[40]!.map(v => Math.round(v / 10))], [[0, 501], null, [100, 0]]);
  // its corner on the world map: 10° E, 53.5009° N; 100 units are 0.000302 degrees of longitude
  assert.ok(Math.abs(map!.x - 190 / 360) < 1e-9 && Math.abs(map!.y - 0.32323) < 1e-3 && Math.abs(map!.k * 360 * 1000 - 0.00302) < 1e-4, JSON.stringify(map));
  assert.deepEqual(I.trackShape(Array(50).fill(53.5), Array(50).fill(10)), { pts: [] }, 'treadmill'); assert.deepEqual(I.trackShape(undefined, undefined), { pts: [] });
  assert.ok(I.windows('2024-06-01', new Date('2026-12-07T10:00:00Z')).length === 3);
});

test('what was run of a workout: its fast steps, not the 1 km laps of the watch', () => {
  // 3 km easy, then km at 3:42 and 3 min jogging between
  const rec = (reps: number) => {
    const time = [0], distance = [0], heartrate = [120]; const go = (sec: number, pace: number, hr: number) => { for (let i = 0; i < sec; i++) { time.push(time.length); distance.push(distance.at(-1)! + 1000 / pace); heartrate.push(hr); } };
    go(900, 300, 140); for (let i = 0; i < reps; i++) { go(444, 222, 180); go(180, 420, 150); } go(600, 330, 150); return { time, distance, heartrate };
  };
  const pace = (start: number, end: number) => ({ start, end, units: 'secs/km' });
  const doc = (fast: any) => ({ steps: [{ distance: 3000, duration: 935, pace: pace(293, 333) }, { reps: 3, steps: [{ ...fast, pace: pace(220, 230) }, { duration: 180, pace: pace(333, 392) }] }, { distance: 2000, pace: pace(333, 392) }] });
  for (const fast of [{ distance: 2000, duration: 450 }, { duration: 444 }]) {
    const r = I.workoutLaps(rec(3), doc(fast)); assert.deepEqual([r.planned, r.found], [3, 3]);
    assert.deepEqual(r.laps.map(l => l.intensity), ['warmup', 'active', 'recovery', 'active', 'recovery', 'active', 'cooldown']);
    for (const l of r.laps.filter(l => l.target)) { assert.ok(Math.abs(l.distance - 2000) < 10 && Math.abs(l.duration - 444) < 3 && l.hr >= 179, JSON.stringify(l)); assert.equal(l.target, '3:40–3:50'); }
  }
  assert.deepEqual([I.workoutLaps(rec(2), doc({ distance: 2000 })).found, I.workoutLaps(rec(0), doc({ distance: 2000 })).planned], [2, 0], 'reps that were not run are not made up');
  const paused = rec(3); for (let i = 1000; i < paused.time.length; i++) paused.time[i] += 300;
  assert.ok(Math.abs(I.workoutLaps(paused, doc({ distance: 2000 })).laps[1].duration - 444) < 12, 'a pause is not running time');
  assert.equal(I.workoutLaps(rec(3), { steps: [{ duration: 3000, pace: pace(300, 320) }] }).found, 0, 'steady run'); assert.equal(I.workoutLaps(rec(3), undefined).found, 0);
});

test('pace targets reach the watch: threshold pace filled in once, workouts sent before are created anew', async () => {
  await S.runAs('emil', async () => {
    let own: number | undefined; const day = E.isoDate(E.addDays(new Date(), 1)), sport = () => [{ id: 7, types: ['Run'], threshold_pace: own }];
    handler = c => { if (/sport-settings/.test(c.url)) own = c.body.threshold_pace; return { json: /wellness|activities/.test(c.url) ? [] : { ...athlete, sportSettings: sport() } }; };
    await I.intervalsConnect('0', KEY_A); S.setDoc('profile', { profile: { efforts: [{ distance: 10000, time: 2400, date: day, source: 'manual' }] } });
    S.setDoc('einheiten', { days: [{ date: day, type: 'quality', title: 'Schwelle', dsl: 'WU 2km Z2; 20min Z4', notes: '' }] });
    calls = []; await I.intervalsUpload();
    const lt2 = 1000 / E.computeState([], S.getDoc('profile').profile, new Date()).zones.anchors.lt2Pace;
    assert.match(calls[1].url, /\/sport-settings\/7\?recalcHrZones=false$/); assert.ok(own && Math.abs(own - lt2) < 0.02, `${own} ${lt2}`);
    assert.deepEqual(calls.map(c => c.method), ['GET', 'PUT', 'GET', 'POST'], 'nothing sent before, nothing to delete');
    assert.equal((await I.fetchMetrics({ athleteId: '0', key: KEY_A })).ltSpeed, undefined, 'the own value does not come back as a measured one');
    calls = []; await I.intervalsUpload(); assert.equal(calls.length, 0);
    const today = E.isoDate(new Date()), doc = S.getDoc('einheiten').days; S.setDoc('einheiten', { days: [{ ...doc[0], date: today }] }); await I.intervalsUpload(); S.setDoc('einheiten', { days: [] });
    assert.equal(I.intervalsUploadPreview().remove, 1);
    const before = handler; handler = c => /activities/.test(c.url) ? { json: c.url.includes('newest=' + day) ? [run(1, today)] : [] } : before(c); await I.intervalsDownload(); handler = before;
    assert.equal(I.intervalsUploadPreview().remove, 0, 'a workout already run stays'); S.setDoc('einheiten', { days: doc }); await I.intervalsUpload();
    // an installation that has sent workouts before; the athlete has a threshold pace of their own
    const st = S.readJson<any>('sync/intervals.json'); delete st.pace; S.writeJson('sync/intervals.json', st); own = 4.1667;
    calls = []; assert.equal((await I.intervalsUpload()).created, 1);
    assert.deepEqual([calls.map(c => c.method), own, calls[1].body.length], [['GET', 'PUT', 'GET', 'POST'], 4.1667, 1]); assert.match(calls[1].url, /bulk-delete/);
    assert.equal((await I.fetchMetrics({ athleteId: '0', key: KEY_A })).ltSpeed, 4.1667);
  });
});

test('single sessions without a plan are sent and removed again', async () => {
  await S.runAs('dora', async () => {
    handler = c => ({ json: c.method === 'PUT' ? { eventsDeleted: 1 } : c.method === 'POST' ? [] : athlete });
    await I.intervalsConnect('0', KEY_A); const date = E.isoDate(E.addDays(new Date(), 1));
    S.setDoc('einheiten', { days: [{ date, dow: E.dowMon(date), type: 'easy', title: 'Lockerer Lauf', dsl: 'RUN 40min 5:30-5:50', notes: '' }] });
    calls = []; assert.equal((await I.intervalsUpload()).created, 1);
    assert.deepEqual([calls[1].body[0].start_date_local, calls[1].body[0].name, calls[1].body[0].description], [date + 'T00:00:00', 'LW · Lockerer Lauf', '- 40m 5:30-5:50/km Pace']);
    S.setDoc('kraft', { items: [{ date, title: 'Kraft', min: 40, notes: 'Kniebeugen 3×8' }] }); calls = [];
    assert.equal((await I.intervalsUpload()).created, 0); assert.equal(calls.length, 0, 'strength never goes to the watch');
    S.deleteDoc('einheiten'); assert.equal((await I.intervalsUpload()).deleted, 1);
  });
});

test('plan: text syntax, upsert by external id, removed days deleted, foreign workouts untouched', async () => {
  await S.runAs('anna', async () => {
    const day = (n: number) => E.isoDate(E.addDays(new Date(), n));
    const plan = (days: any[]) => S.setDoc('plan', { plan: { rpPace: 300, weeks: [{ days }] } });
    plan([{ date: day(1), title: 'Intervalle', dsl: 'WU 15min Z2; 5x(1000m 4:00, 2min Z1); CD 10min Z1' }, { date: day(2), title: 'Locker', dsl: 'RUN 40min 5:30' }, { date: day(3), title: 'Lap', dsl: 'RUN lap Z1' }]);
    const zones = E.computeState([], {}, day(0), null).zones;
    const w = I.dayToIntervals({ date: day(1), title: 'Intervalle', dsl: 'WU 15min Z2; 5x(1000m 4:00, 400m 5:00); CD 10min Z1' }, zones, 300);
    assert.equal(w.name, 'LW · Intervalle');
    assert.match(w.description, /\n\n5x\n- 1km 3:55-4:05\/km Pace\n- 400mtr 4:55-5:05\/km Pace\n\n- Auslaufen 10m/);
    assert.equal(I.dayToIntervals({ date: day(2), title: 'L', dsl: 'RUN 40min 5:30' }, zones, 300).description, '- 40m 5:25-5:35/km Pace');

    calls = [];
    handler = c => ({ json: c.method === 'GET' ? { sportSettings: [{ id: 7, types: ['Run'], threshold_pace: 4.2 }] } : c.url.includes('bulk-delete') ? { eventsDeleted: c.body.length } : c.body.map((e: any) => ({ ...e, push_errors: null })) });
    const r1 = await I.intervalsUpload();
    assert.deepEqual([r1.created, r1.deleted, r1.errors.length], [2, 0, 1], 'lap step reported, not sent');
    const { body: sent, url } = calls.find(c => c.method === 'POST')!;
    assert.match(url, /events\/bulk\?upsert=true/);
    assert.deepEqual(sent.map((e: any) => [e.category, e.type, e.external_id, e.start_date_local]), [day(1), day(2)].map(d => ['WORKOUT', 'Run', 'lw-anna-' + d, d + 'T00:00:00']));

    plan([{ date: day(1), title: 'Intervalle', dsl: 'WU 15min Z2; 5x(1000m 4:00, 2min Z1); CD 10min Z1' }, { date: day(4), title: 'Neu', dsl: 'RUN 30min 5:30' }]);
    calls = [];
    const p = I.intervalsUploadPreview();
    assert.deepEqual([p.create, p.unchanged, p.remove], [1, 1, 1]);
    const r2 = await I.intervalsUpload();
    assert.deepEqual([r2.created, r2.deleted], [1, 1]);
    const del = calls.find(c => c.url.includes('bulk-delete'))!;
    assert.deepEqual(del.body, [{ external_id: 'lw-anna-' + day(2) }], 'only Laufwerk ids are deleted');
    assert.equal((await I.intervalsUpload()).created, 0, 'nothing changed: nothing sent');
  });
});

test('two Laufwerks, one calendar: the last one to send wins, no day twice', async () => {
  const day = (n: number) => E.isoDate(E.addDays(new Date(), n));
  let cal: any[] = [{ category: 'WORKOUT', name: 'Eigenes', start_date_local: day(1) + 'T00:00:00' }, { category: 'WORKOUT', external_id: 'lw-alt-' + day(-1), start_date_local: day(-1) + 'T00:00:00' }];
  handler = c => {
    if (c.url.includes('bulk-delete')) { const ids = c.body.map((x: any) => x.external_id), n = cal.length; cal = cal.filter(e => !ids.includes(e.external_id)); return { json: { eventsDeleted: n - cal.length } }; }
    if (c.method === 'POST') { cal = [...cal.filter(e => !c.body.some((b: any) => b.external_id === e.external_id)), ...c.body]; return { json: c.body }; }
    return { json: c.url.includes('/events?') ? cal : athlete };
  };
  const send = (who: string, title: string, days: number[]) => S.runAs(who, async () => {
    if (!I.intervalsConnected()) await I.intervalsConnect('0', KEY_A);
    S.setDoc('einheiten', { days: days.map(n => ({ date: day(n), type: 'easy', title: n === 1 ? title : 'Locker', dsl: 'RUN 40min 5:30', notes: '' })) });
    return I.intervalsUpload();
  });
  const mine = () => cal.filter(e => e.external_id && e.start_date_local >= day(0)).map(e => e.external_id).sort();
  await send('pc', 'A', [1, 2, 3]);
  assert.equal((await send('server', 'B', [1, 2])).deleted, 3);
  assert.deepEqual(mine(), [1, 2].map(n => 'lw-server-' + day(n)));
  assert.equal((await send('pc', 'A', [1, 2, 3])).created, 0, 'unchanged plan: does not take over'); assert.equal(mine().length, 2);
  assert.equal((await send('pc', 'C', [1, 2, 3])).created, 3, 'one day changed: the days removed meanwhile come back too');
  assert.deepEqual(mine(), [1, 2, 3].map(n => 'lw-pc-' + day(n)));
  assert.equal(cal.length, 5, 'own workouts of the athlete and past days stay');
});

test('calendar for the coach: Laufwerk entries marked, delete by id, input checked', async () => {
  await S.runAs('anna', async () => {
    handler = c => c.method === 'GET'
      ? { json: [{ id: 11, start_date_local: '2026-12-10T00:00:00', category: 'WORKOUT', name: 'LW · Intervalle', external_id: 'lw-anna-2026-12-10' }, { id: 12, start_date_local: '2026-12-11T00:00:00', category: 'WORKOUT', name: 'Garmin-Workout' }] }
      : { json: {} };
    const ev = await I.intervalsCalendar('2026-12-07', '2026-12-31');
    assert.deepEqual(ev.map((e: any) => [e.id, e.date, e.laufwerk]), [[11, '2026-12-10', true], [12, '2026-12-11', false]]);
    await assert.rejects(I.intervalsCalendar('2026-12-31', '2026-12-07'), /Zeitraum/);
    await assert.rejects(I.intervalsCalendar('2025-01-01', '2026-12-31'), /ein Jahr/);
    calls = [];
    assert.deepEqual(await I.intervalsDeleteEvents([12, 'x', -1]), { deleted: 1, errors: [] });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'DELETE');
    assert.match(calls[0].url, /\/athlete\/0\/events\/12$/);
    await assert.rejects(I.intervalsDeleteEvents([]), /Keine gültigen IDs/);
    assert.equal(I.intervalsLocalStatus().uploaded, 0, 'send state reset so the next send recreates Laufwerk days');
  });
});

test('resting HR: lowest plausible daily value of 30 days, implausible values and setting ignored', async () => {
  const today = E.isoDate(new Date()), d = (n: number) => E.isoDate(E.addDays(today, -n));
  handler = c => /\/wellness\?/.test(c.url)
    ? { json: [{ id: d(40), restingHR: 41 }, { id: d(10), restingHR: 55 }, { id: d(5), restingHR: 20 }, { id: today, restingHR: 144 }] }
    : { json: { ...athlete, icu_resting_hr: 144 } };
  assert.equal((await I.fetchMetrics({ athleteId: '0', key: KEY_A })).restHr, 55);
  handler = c => /\/wellness\?/.test(c.url) ? { json: [{ id: today, restingHR: 144 }] } : { json: { ...athlete, icu_resting_hr: 144 } };
  assert.equal((await I.fetchMetrics({ athleteId: '0', key: KEY_A })).restHr, undefined, 'nothing plausible: no value, the profile decides');
});
