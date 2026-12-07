import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import './tmpdata';
import * as S from '../lib/store';
import { readNote, isoWeek } from '../lib/vault';
import { mergeAndStore, loadActivities } from '../lib/activities';
import { rebuildKnowledge } from '../lib/knowledge';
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
