import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import './tmpdata';
import * as S from '../lib/store';
import { readNote, isoWeek } from '../lib/vault';
import { mergeAndStore, loadActivities } from '../lib/activities';
import { rebuildKnowledge, paceCheck } from '../lib/knowledge';
import { retrieve } from '../lib/rag';
import E from '../lib/engine';

test('generated notes: weeks, Belastung, Leistung, Historie, races', () => S.runAs('k', () => {
  const today = E.isoDate(new Date());
  // two years: a run every 3rd day, a 3-week break, a race every 4 months
  const acts: any[] = [];
  for (let d = 730; d >= 1; d -= 3) {
    if (d > 300 && d < 322) continue;
    const date = E.isoDate(E.addDays(today, -d));
    const race = d % 120 === 1;
    acts.push({ date, start: date + 'T07:00:00Z', sport: 'run', name: race ? 'Stadtlauf' : 'Locker', distance: race ? 10000 : 8000 + (d % 5) * 100, duration: race ? 2400 : 2880, hr: 145, maxHr: 170, race, source: 't' });
  }
  const last = acts[acts.length - 1];
  S.setDoc('checkins', { items: [{ date: last.date, sleep: 3, fatigue: 2, soreness: 2, stress: 2, motivation: 4, pain: false }] });
  const mon = E.isoDate(E.mondayOf(last.date));
  S.setDoc('plan', { plan: { goal: { name: '10 km', distance: 10000, raceDate: E.isoDate(E.addDays(today, 30)) }, rpPace: 240, skeleton: { phases: [] }, weeks: [{ index: 1, start: mon, phaseLabel: 'Aufbau', days: [] }] } });
  S.setDoc('garmin', { vo2max: 54, vo2maxDate: today, fetchedAt: today });
  mergeAndStore(acts);
  const all = loadActivities();

  // 3.1 week note: links + app metrics
  const wk = readNote(S.vaultPath('Training', 'Wochen', `${isoWeek(last.date)}.md`))!;
  const inWeek = all.filter(a => E.isoDate(E.mondayOf(a.date)) === mon);
  assert.equal(wk.data.laeufe, inWeek.length);
  assert.equal(wk.data.km, Math.round(inWeek.reduce((s, a) => s + a.distance, 0) / 100) / 10);
  assert.match(wk.body, new RegExp(`\\[\\[W01 ${mon}\\]\\]`));
  assert.match(wk.body, new RegExp(`\\[\\[${last.date}\\]\\]`));
  assert.match(wk.body, new RegExp(`\\[\\[${last.date} ${last.name}`));
  const st = E.computeState(all, S.getDoc('profile').profile, today, S.getDoc('garmin'));
  const bel = readNote(S.vaultPath('Belastung.md'))!;
  assert.equal(bel.data.ctl, Math.round(st.metrics.ctl));
  assert.match(bel.body, /## Check-in/);
  fs.writeFileSync(S.vaultPath('Belastung.md'), fs.readFileSync(S.vaultPath('Belastung.md'), 'utf8').replace(/ctl: \d+/, 'ctl: 999'));
  mergeAndStore([]);
  assert.equal(readNote(S.vaultPath('Belastung.md'))!.data.ctl, Math.round(st.metrics.ctl));

  // 3.2 Leistung text matches the app
  const lei = readNote(S.vaultPath('Leistung.md'))!;
  assert.equal(lei.data.vo2max, 54);
  assert.match(lei.body, new RegExp(`LT2 \\(anaerobe Schwelle\\): ${E.fmtPace(st.zones.anchors.lt2Pace)}/km`));
  assert.match(lei.body, /## Trainingszonen[\s\S]*## Wettkampfprognosen[\s\S]*## VO₂max-Verlauf/);

  // 3.3 Historie: yearly/monthly sums, every race has a linked note
  const hi = readNote(S.vaultPath('Historie.md'))!.body;
  const y = today.slice(0, 4), m = last.date.slice(0, 7);
  const kmY = all.filter(a => a.date.startsWith(y)).reduce((s, a) => s + a.distance / 1000, 0);
  const kmM = all.filter(a => a.date.startsWith(m)).reduce((s, a) => s + a.distance / 1000, 0);
  const f0 = (x: number) => Number(x).toLocaleString('de-DE', { maximumFractionDigits: 0 });
  assert.match(hi, new RegExp(`\\| ${y} \\| ${f0(kmY)} \\|`));
  assert.match(hi, new RegExp(`\\| ${m} \\| ${f0(kmM)} \\|`));
  assert.match(hi, /## Pausen[\s\S]*Tage ohne Lauf/);
  const races = all.filter(a => a.race);
  assert.equal(fs.readdirSync(S.vaultPath('Wettkämpfe')).length, races.length);
  for (const r of races) assert.match(hi, new RegExp(`\\[\\[${r.date} 10 km\\]\\]`));
  const rn = readNote(S.vaultPath('Wettkämpfe', `${races[0].date} 10 km.md`))!;
  assert.match(rn.data.aktivitaet, new RegExp(`\\[\\[${races[0].date} Stadtlauf`));
}));

test('plan against actual: easy runs are judged by pace, structured ones by their laps', () => {
  const z = E.computeState([], { efforts: [{ distance: 10000, time: 2280, date: '2026-01-01' }] }, '2026-02-01', null).zones;
  const fast = E.resolveTarget({ type: 'zone', zone: 2 }, z).fast;
  const run = (pace: number): any => ({ distance: 10000, duration: pace * 10 });
  assert.equal(paceCheck('RUN 10km Z2', run(fast + 20), z), 'locker genug');
  assert.match(paceCheck('RUN 10km Z2', run(fast - 20), z), /^20 s\/km schneller/);
  assert.match(paceCheck('RUN 8km Z2; 6x(20s Z6, 1min Z1)', run(fast - 20), z), /schneller/); // strides do not make it a hard session
  assert.match(paceCheck('WU 15min Z2; 5x(1000m Z5, 2min Z1); CD 10min Z1', run(fast), z), /Runden/);
  assert.equal(paceCheck('kaputt', run(fast), z), '');
});

test('weekly review: plan section covers last and current week, the latest review reaches the coach', () => S.runAs('wr', async () => {
  const today = E.isoDate(new Date()), mon = E.isoDate(E.mondayOf(today)), last = E.isoDate(E.addDays(mon, -7));
  const day = (date: string, title: string) => ({ date, dow: E.dowMon(date), type: 'easy', title, dsl: 'RUN 10km Z2', notes: '', estKm: 10, estMin: 50 });
  const tue = E.isoDate(E.addDays(last, 1)), wed = E.isoDate(E.addDays(last, 2));
  S.setDoc('profile', { profile: { efforts: [{ distance: 10000, time: 2280, date: last }] } });
  S.setDoc('plan', { plan: { goal: { name: 'M', distance: 42195, raceDate: E.isoDate(E.addDays(today, 60)) }, rpPace: 240, skeleton: { phases: [] }, weeks: [{ index: 1, start: last, days: [day(last, 'Montagslauf'), day(tue, 'Ausfall')] }, { index: 2, start: mon, days: [] }] } });
  const act = (date: string) => ({ date, start: date + 'T07:00:00Z', sport: 'run', name: 'Lauf', distance: 11000, duration: 3600, source: 't' });
  mergeAndStore([act(last), act(wed)] as any);
  const body = readNote(S.vaultPath('Plan.md'))!.body;
  assert.match(body, new RegExp(`Woche ab ${last}: geplant 20,0 km, gelaufen 22,0 km`));
  assert.match(body, /geplant Montagslauf .* → gelaufen 11,0 km/);
  assert.match(body, /geplant Ausfall .* → nicht gelaufen/);
  assert.match(body, new RegExp(`- ${wed} \\(Mi\\): ohne Planeinheit gelaufen`));

  S.setDoc('rueckblick-' + E.isoDate(E.addDays(last, -7)), { datum: last, text: 'ALTER Schwerpunkt' });
  S.setDoc('rueckblick-' + wed, { datum: today, text: '# Urteil\nSchwerpunkt: lockere Läufe bremsen' }); // any day of the week ends in the same note
  const n = readNote(S.vaultPath('Rückblicke', `Rückblick ${isoWeek(last)}.md`))!;
  assert.equal(n.data.von, last);
  const { context } = await retrieve('xyz', 'coach');
  assert.match(context, /lockere Läufe bremsen/);
  assert.doesNotMatch(context, /ALTER/);
  S.deleteDoc('rueckblicke');
  assert.equal(fs.readdirSync(S.vaultPath('Rückblicke')).length, 0);
  assert.ok(S.DOC_NAMES.test('rueckblick-' + mon) && !S.DOC_NAMES.test('rueckblick-../x'));
}));

test('single sessions without a plan reach the coach', async () => {
  const { retrieve } = await import('../lib/rag');
  await S.runAs('solo', async () => {
    const date = E.isoDate(E.addDays(new Date(), 2));
    S.setDoc('einheiten', { days: [{ date, dow: E.dowMon(date), type: 'quality', title: 'Schwellenlauf', dsl: 'WU 15min Z2; 20min 4:10-4:20; CD 10min Z1', notes: '', estKm: 10, estMin: 50 }] });
    rebuildKnowledge();
    assert.equal(S.getDoc('einheiten').days[0].title, 'Schwellenlauf', 'the text of the note keeps the data');
    const { context } = await retrieve('Was steht an?', 'coach');
    assert.match(context, new RegExp(`Nächste 14 Tage[^]*${date} \\(.., einzelne Einheit\\): \\*\\*Schwellenlauf`));
    S.deleteDoc('einheiten'); rebuildKnowledge();
    assert.doesNotMatch((await retrieve('Was steht an?', 'coach')).context, /Schwellenlauf/);
  });
});
