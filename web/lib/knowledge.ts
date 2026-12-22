/*
 * Erzeugte Notizen im Vault des Nutzers (Wissensbasis für Mensch und KI), neu nach jeder Datenänderung:
 *   Leistung.md (Text)       Profil, VO₂max, Schwellen, Zonen, Prognosen, Bestleistungen, VO₂max-Verlauf
 *   Belastung.md             kurzfristig: CTL/ATL/TSB, letzte 7 Tage, 4 Wochen, Check-in
 *   Historie.md              langfristig: Umfang je Monat/Jahr, Verlauf CTL/VO₂max, Wettkämpfe, Pläne, Pausen
 *   Wettkämpfe/<Datum> <Distanz>.md   je Wettkampf
 *   Plan.md, Vorlage.md (Text)        nächste 14 Tage, Soll/Ist, Vorlagenwochen ab jetzt
 *   Einzelne Einheiten.md (Text)      dasselbe ohne Plan, aus den einzeln angelegten Einheiten
 *   Training/Wochen/YYYY-Www.md       jede Trainingswoche mit Kennzahlen im Frontmatter
 */
import fs from 'fs';
import path from 'path';
import { dataPath, getDoc, vaultPath } from './store';
import { loadActivities } from './activities';
import { writeNote, writeBody, readNote, removeNote, walkVault, isoWeek, planBody, vorlageBody, activityNoteNames, actKey, safeFile } from './vault';
import E, { Activity } from './engine';

const f1 = (x: number | null | undefined, d = 0) => x == null || !isFinite(x) ? '–' : Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const DOW = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function actLine(a: Activity, zones: any, profile: any, links: Map<string, string>) {
  const pace = a.sport === 'run' && a.distance > 0 ? E.fmtPace(a.duration / (a.distance / 1000)) + '/km' : '–';
  const z = zones && a.sport === 'run' && a.distance > 0 ? 'Z' + (E.zoneOfSpeed(zones, a.distance / a.duration) + 1) : '–';
  const load = Math.round(E.activityLoad(a, zones, profile));
  const n = links.get(actKey(a));
  return `| ${a.date} (${DOW[E.dowMon(a.date)]}) | ${a.race ? '**Wettkampf** ' : ''}${n ? `[[${n}\\|${(a.name || a.sport).replace(/\|/g, '/')}]]` : (a.name || a.sport).replace(/\|/g, '/')} | ${a.sport} | ${f1(a.distance / 1000, 1)} | ${E.fmtTime(a.duration)} | ${pace} | ${a.hr ? Math.round(a.hr) : '–'} | ${z} | ${load} |`;
}
const ACT_HEAD = '| Datum | Einheit | Sport | km | Zeit | Pace | Ø HF | Zone (Ø) | Belastung |\n|---|---|---|---|---|---|---|---|---|';

/** Easy sessions: average pace against the prescribed easy zone. Structured sessions can only be judged by their laps. */
export function paceCheck(dsl: string, run: Activity, zones: any): string {
  let steps: any[]; try { steps = E.parseWorkout(dsl).flatMap((s: any) => s.kind === 'repeat' ? s.steps : [s]); } catch { return ''; }
  if (!zones || !(run.distance > 0)) return '';
  const main = steps.filter(s => !((s.dur.type === 'time' && s.dur.value <= 30) || (s.dur.type === 'distance' && s.dur.value <= 200))); // strides hardly move the average
  if (!main.length || !main.every(s => s.target?.type === 'zone' && s.target.zone <= 2)) return 'Zieltempo nur über die Runden prüfbar (activity_details)';
  const fast = E.resolveTarget({ type: 'zone', zone: Math.max(...main.map(s => s.target.zone)) }, zones).fast;
  const diff = Math.round(fast - run.duration / (run.distance / 1000));
  return diff > 5 ? `${diff} s/km schneller als locker vorgesehen (nicht schneller als ${E.fmtPace(fast)}/km)` : 'locker genug';
}

export function rebuildKnowledge() {
  const acts: Activity[] = [];
  loadActivities().forEach(a => acts.push(a));
  acts.sort((a, b) => (a.start || a.date) < (b.start || b.date) ? -1 : 1);
  const profile = getDoc('profile')?.profile ?? {};
  const plan = getDoc('plan')?.plan ?? null, single: any[] = getDoc('einheiten')?.days ?? [];
  const checkins: any[] = getDoc('checkins')?.items ?? [];
  const today = E.isoDate(new Date());
  const garmin = getDoc('garmin');
  const src = garmin?.source === 'intervals' ? 'Uhr über Intervals.icu' : 'Garmin'; // ältere Werte stammen direkt von Garmin
  const st = E.computeState(acts, profile, today, garmin);
  const z = st.zones, m = st.metrics, an = st.analysis;
  const links = activityNoteNames();
  const link = (a: any) => { const n = links.get(actKey(a)); return n ? `[[${n}]]` : ''; };

  // form.md
  let form = '# Leistung\n\nSiehe [[Profil]] · [[Belastung]] · [[Historie]]\n\n';
  // Nutzerprofil: Angaben des Athleten (Einstellungen) + gemessene Werte aus den Aktivitäten
  const DOW = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], AV: any = { none: 'keine Zeit', little: 'wenig (eher kürzere Einheiten)', much: 'viel' };
  const measuredMax = acts.reduce((mx, a) => (a.maxHr || 0) > mx ? (a.maxHr as number) : mx, 0);
  const bmi = profile.heightCm && profile.weightKg ? profile.weightKg / Math.pow(profile.heightCm / 100, 2) : null;
  form += '## Nutzerprofil\n\n'
    + `- Name: ${profile.name || '–'}\n- Alter: ${profile.age ? profile.age + ' Jahre' : 'unbekannt'}\n- Größe: ${profile.heightCm ? profile.heightCm + ' cm' : 'unbekannt'}, Gewicht: ${profile.weightKg ? profile.weightKg + ' kg' : 'unbekannt'}${bmi ? `, BMI ${f1(bmi, 1)} (berechnet)` : ''}\n`
    + `- Max-HF: ${garmin?.maxHr ? garmin.maxHr + ` (${src})` : profile.maxHR ? profile.maxHR + ' (Angabe)' : 'nicht angegeben'}${measuredMax ? `; höchster gemessener Wert in den Aktivitäten: ${measuredMax}` : ''}${profile.age ? `; Altersformel Tanaka: ${Math.round(208 - 0.7 * profile.age)} (geschätzt)` : ''}\n`
    + `- Ruhe-HF: ${garmin?.restHr ? garmin.restHr + ` (${src})` : profile.restHR ? profile.restHR + ' (Angabe)' : 'unbekannt'}\n`
    + `- Lauftage/Woche: ${profile.daysPerWeek || 'nicht festgelegt'}, bevorzugter Tag für den langen Lauf: ${DOW[profile.longRunDay ?? 6]}\n`
    + `- Zeit pro Wochentag: ${Array.isArray(profile.availability) ? profile.availability.map((v: string, i: number) => `${DOW[i]} ${AV[v] || 'flexibel'}`).join(', ') : 'nicht angegeben'}\n`
    + `- Durchschnitt: ${f1(an.kmWeekAvg4)} km/Woche (4 Wo.), ${f1(an.kmWeekAvg12)} km/Woche (12 Wo.), ${f1(an.runsPerWeek8 ?? 0, 1)} Läufe/Woche (8 Wo.)\n\n`;
  if (!st.perf) form += 'Noch keine Leistungsdaten (keine Bestleistung, keine schnellen Läufe).\n';
  else {
    form += garmin
      ? `## Leistungswerte\n\n- Quelle: ${src} (abgerufen ${String(garmin.fetchedAt || '').slice(0, 10)}): ${[garmin.vo2max && 'VO₂max', (garmin.ltSpeed || garmin.ltHr) && 'Laktatschwelle', garmin.maxHr && 'Max-HF', garmin.restHr && 'Ruhe-HF', garmin.hrZoneFloors && 'HF-Zonen', garmin.predictions && 'Wettkampfprognosen'].filter(Boolean).join(', ') || 'keine Werte'}. Pace-Zonen und CS berechnet Laufwerk daraus.\n`
        + (garmin.vo2max ? `- VO₂max (${src}): ${f1(garmin.vo2max, 1)}${garmin.vo2maxDate ? ` (Stand ${garmin.vo2maxDate})` : ''}\n` : `- VO₂max-Schätzung (VDOT nach Daniels): ${f1(st.vdot, 1)}\n`)
        + `${garmin.ltDate ? `- Laktatschwelle zuletzt bestimmt am ${garmin.ltDate}\n` : ''}- Kritische Geschwindigkeit (CS, ${garmin.predictions ? 'aus Garmin-Prognosen' : 'aus Bestleistungen und Läufen'}): ${E.fmtPace(1000 / st.perf.cs)}/km\n- D′ (anaerobe Reserve über CS): ${f1(st.perf.dPrime)} m\n`
      : `## Leistungswerte\n\n- VO₂max-Schätzung (VDOT nach Daniels): ${f1(st.vdot, 1)}\n- Kritische Geschwindigkeit (CS): ${E.fmtPace(1000 / st.perf.cs)}/km\n- D′ (anaerobe Reserve über CS): ${f1(st.perf.dPrime)} m\n- Alle Leistungswerte sind aus Bestleistungen und Läufen berechnet bzw. geschätzt, nicht im Labor gemessen.\n`;
    if (z) form += `- LT1 (aerobe Schwelle): ${E.fmtPace(z.anchors.lt1Pace)}/km${z.anchors.lt1hr ? `, ca. ${z.anchors.lt1hr} bpm` : ''}\n- LT2 (anaerobe Schwelle): ${E.fmtPace(z.anchors.lt2Pace)}/km${z.anchors.lthr ? `, LTHR ${z.anchors.lthr} bpm` : ''}\n- LT1 liegt bei ${f1(z.anchors.lt1Fraction * 100)} % von CS\n`;
    form += '\n';
    if (z) form += '## Trainingszonen (Pace und Herzfrequenz)\n\n| Zone | Name | Pace /km | HF |\n|---|---|---|---|\n' + z.zones.map((q: any) => `| ${q.id} | ${q.name} | ${q.paceSlow ? E.fmtPace(q.paceFast) + '–' + E.fmtPace(q.paceSlow) : 'langsamer als ' + E.fmtPace(q.paceFast)} | ${q.hrLow ? q.hrLow + '–' + q.hrHigh : '–'} |`).join('\n') + '\n\n';
    form += '## Wettkampfprognosen\n\n' + st.predictions.map((p: any) => `- ${E.distLabel(p.distance)}: ${E.fmtTime(p.time)} (${E.fmtPace(p.time / (p.distance / 1000))}/km)`).join('\n') + '\n\n';
    form += '## Bestleistungen (Grundlage der Werte)\n\n' + st.efforts.map((e: any) => { const a = e.source === 'activity' ? acts.find(x => x.date === e.date && Math.round(x.distance) === Math.round(e.distance) && Math.round(x.duration) === Math.round(e.time)) : null; return `- ${e.date || '–'}: ${E.distLabel(e.distance)} in ${E.fmtTime(e.time)} (${e.source === 'activity' ? 'aus Aktivitäten' : e.source === 'pb' ? 'bestätigt aus Aktivität' : e.source === 'garmin' ? 'Garmin-Prognose' : 'manuell'})${a && link(a) ? ' ' + link(a) : ''}`; }).join('\n') + '\n';
  }
  // belastung.md
  const last7 = acts.filter(a => a.date > E.isoDate(E.addDays(today, -7)) && a.date <= today);
  const last28 = st.weekly.slice(-4);
  let bel = '# Kurzfristige Belastung\n\n';
  bel += `## Kennzahlen heute (${today})\n\n- Fitness CTL (42 Tage): ${f1(m.ctl)}\n- Ermüdung ATL (7 Tage): ${f1(m.atl)}\n- Form TSB: ${f1(m.tsb)}\n- Akut:chronisch (ACWR): ${m.acwr == null ? '–' : f1(m.acwr, 2)}\n- Monotonie (7 Tage): ${f1(m.monotony, 2)}\n- Laufkilometer letzte 7 Tage: ${f1(m.km7, 1)}; Ø 4 Wochen: ${f1(m.kmWeekAvg4, 1)}; Ø 12 Wochen: ${f1(m.kmWeekAvg12, 1)}\n\n`;
  bel += '## Trainings der letzten 7 Tage\n\n' + (last7.length ? ACT_HEAD + '\n' + last7.map(a => actLine(a, z, profile, links)).join('\n') : 'Keine Aktivitäten.') + '\n\n';
  bel += '## Letzte 4 Wochen\n\n| Woche ab | km | Stunden | Läufe | längster Lauf km |\n|---|---|---|---|---|\n' + last28.map((w: any) => `| ${w.week} | ${f1(w.km, 1)} | ${f1(w.hours, 1)} | ${w.runs} | ${f1(w.longest, 1)} |`).join('\n') + '\n\n';
  bel += '## Tagesbelastung letzte 14 Tage\n\n' + st.series.slice(-14).map((d: any) => `- ${d.date}: Belastung ${Math.round(d.load)}, CTL ${f1(d.ctl)}, ATL ${f1(d.atl)}, TSB ${f1(d.tsb)}`).join('\n') + '\n';
  if (st.dist && st.dist.totalSec > 60) bel += `\n## Intensitätsverteilung 28 Tage (nach Ø-Pace)\n\n${st.dist.share.map((s: number, i: number) => `Z${i + 1} ${Math.round(s * 100)} %`).join(', ')}\n`;
  // checkin.md
  const ck = checkins[checkins.length - 1];
  let ci = '## Check-in\n\n';
  if (!ck) ci += 'Noch kein Check-in.\n';
  else {
    const r = E.readiness(ck, m, profile.restHR);
    ci += `### Aktueller Check-in [[${ck.date}]] (${ck.date}${ck.date === today ? ', heute' : ''})\n\n- Schlaf: ${ck.sleep}/5\n- Müdigkeit: ${ck.fatigue}/5 (5 = platt)\n- Beine/Muskelkater: ${ck.soreness}/5 (5 = schwer)\n- Stress: ${ck.stress}/5\n- Motivation: ${ck.motivation}/5\n- Schmerzen: ${ck.pain ? 'ja' : 'nein'}\n${ck.rhr ? `- Ruhepuls: ${ck.rhr}\n` : ''}${ck.note ? `- Notiz: ${ck.note}\n` : ''}- Tagesform: ${r.score}/100 (${r.level === 'go' ? 'bereit' : r.level === 'caution' ? 'vorsichtig' : 'erholen'})${r.why.length ? ' – ' + r.why.join(', ') : ''}\n\n`;
    ci += '### Verlauf\n\n' + checkins.slice(-14, -1).reverse().map(c => `- ${c.date}: Schlaf ${c.sleep}, Müdigkeit ${c.fatigue}, Beine ${c.soreness}, Stress ${c.stress}, Motivation ${c.motivation}${c.pain ? ', Schmerzen' : ''}${c.note ? ` – ${c.note}` : ''}`).join('\n') + '\n';
  }
  // historie.md
  let hi = '# Trainingshistorie\n\n## Status\n\n';
  hi += `- Letzter Wettkampf: ${an.lastRace ? `${E.distLabel(an.lastRace.distance)} am ${an.lastRace.date}${an.lastRace.time ? ' in ' + E.fmtTime(an.lastRace.time) : ''} (vor ${an.daysSinceRace} Tagen)` : 'keiner erkannt'}\n- Offene Regeneration: ${an.recoveryRemaining} Tage\n- Frischer Trainingsblock: ${an.recentBlock ? 'ja' : 'nein'}\n- Trainingspause/Detraining: ${an.detrained ? 'ja' : 'nein'}\n- Letzter Lauf vor ${an.gapDays ?? '–'} Tagen, längste Pause (6 Wochen): ${an.longestGap42} Tage\n- CTL ${f1(an.ctl)} von max. ${f1(an.peakCtl90)} in 90 Tagen\n\n`;
  const races = E.detectRaces(acts, st.perf).concat((profile.history || []).filter((h: any) => h.kind === 'race'));
  hi += '## Wettkämpfe\n\n' + (races.length ? races.map((r: any) => `- ${r.date}: ${E.distLabel(r.distance)}${r.time ? ' in ' + E.fmtTime(r.time) : ''}${r.name ? ` (${r.name})` : ''}`).join('\n') : 'Keine.') + '\n\n';
  const plans = (profile.history || []).filter((h: any) => h.kind === 'plan');
  if (plans.length) hi += '## Abgeschlossene Pläne\n\n' + plans.map((p: any) => `- ${p.date}: ${E.distLabel(p.distance)}`).join('\n') + '\n\n';
  hi += '## Wochenumfang 16 Wochen\n\n' + st.weekly.map((w: any) => `- ${w.week}: ${f1(w.km, 1)} km, ${w.runs} Läufe, längster ${f1(w.longest, 1)} km`).join('\n') + '\n';
  // plan.md
  let pl = '';
  if (plan) pl += `## Ziel\n\n- ${plan.goal.name}: ${E.distLabel(plan.goal.distance)} am ${plan.goal.raceDate}${plan.goal.targetTime ? `, Zielzeit ${E.fmtTime(plan.goal.targetTime)}` : ''}\n- Renntempo: ${E.fmtPace(plan.rpPace)}/km\n- Phasen: ${plan.skeleton.phases.map((p: any) => `${p.name} ${p.weeks} Wo.`).join(', ')}\n\n`;
  if (plan || single.length) {
    const all = (plan?.weeks || []).flatMap((w: any) => w.days.map((d: any) => ({ ...d, where: `Woche ${w.index}, ${w.phaseLabel}` }))).concat(single.map(d => ({ ...d, where: 'einzelne Einheit' }))).sort((a: any, b: any) => a.date < b.date ? -1 : 1);
    const next = all.filter((d: any) => d.date >= today && d.date <= E.isoDate(E.addDays(today, 14)));
    pl += '## Nächste 14 Tage\n\n' + (next.length ? next.map((d: any) => `- ${d.date} (${DOW[d.dow]}, ${d.where}): **${d.title}** – ${E.describeWorkout(d.dsl, z, plan?.rpPace).join('; ')} (≈${d.estKm} km, ${d.estMin} min)`).join('\n') : 'Keine Einheiten.') + '\n\n';
    const thisMon = E.isoDate(E.mondayOf(today)), lastMon = E.isoDate(E.addDays(thisMon, -7));
    pl += '## Soll/Ist Vorwoche und laufende Woche\n\n';
    for (const mon of [lastMon, thisMon]) {
      if (!(plan && mon >= plan.weeks[0]?.start) && !single.some(d => d.date >= mon && d.date < E.isoDate(E.addDays(mon, 7)))) continue;
      let soll = 0, ist = 0; const rows: string[] = [];
      for (let i = 0; i < 7; i++) {
        const date = E.isoDate(E.addDays(mon, i)); if (date > today) break;
        const d = all.find((x: any) => x.date === date), done = acts.filter(a => a.date === date && a.sport === 'run');
        done.forEach(a => { ist += a.distance / 1000; });
        if (d) soll += d.estKm || 0;
        if (!d && !done.length) continue;
        const ran = done.map(a => { const c = d ? paceCheck(d.dsl, a, z) : ''; return `gelaufen ${f1(a.distance / 1000, 1)} km in ${E.fmtTime(a.duration)} (${E.fmtPace(a.duration / (a.distance / 1000))}/km${a.hr ? `, HF ${Math.round(a.hr)}` : ''})${c ? ': ' + c : ''}`; }).join(', ');
        rows.push(`- ${date} (${DOW[i]}): ${d ? `geplant ${d.title} (≈${d.estKm} km, ${d.dsl}) → ${ran || (date === today ? 'heute, noch offen' : 'nicht gelaufen')}` : `ohne Planeinheit ${ran}`}`);
      }
      pl += `Woche ab ${mon}${mon === thisMon ? ' (bis heute)' : ''}: geplant ${f1(soll, 1)} km, gelaufen ${f1(ist, 1)} km\n${rows.join('\n') || '- Keine Einheiten.'}\n\n`;
    }
  }
  // vorlage.md: only the template weeks matching the current plan week and the next two (context budget)
  const vorlage = getDoc('vorlage');
  let vo = '';
  if (vorlage && plan) {
    const p = vorlage.prerequisites || {};
    const map = E.templateWeekMap(plan.weeks.length, vorlage.weeks.length);
    const cur = Math.max(0, plan.weeks.findIndex((w: any) => today < E.isoDate(E.addDays(w.start, 7))));
    const from = Math.max(1, cur - map.buildWeeks + map.fromWeek);
    const pre = [p.raceTime ? `${E.distLabel(p.raceDistance)} in ${E.fmtTime(p.raceTime)}` : '', p.weeklyKmMin ? `${p.weeklyKmMin}${p.weeklyKmMax ? '–' + p.weeklyKmMax : ''} km/Woche` : '', p.sessionsPerWeek ? `${p.sessionsPerWeek} Einheiten/Woche` : ''].filter(Boolean).join(', ');
    vo += `## Stand\n\n- ${vorlage.title} (${vorlage.source}${vorlage.url ? ', ' + vorlage.url : ''}), abgerufen ${String(vorlage.fetchedAt || '').slice(0, 10)}\n- ${vorlage.weeks.length} Wochen${pre ? '; Voraussetzungen: ' + pre : ''}\n${vorlage.notes ? '- Hinweise: ' + vorlage.notes + '\n' : ''}`
      + `\n## Vorlagenwochen ab jetzt (Planwoche ${cur + 1})\n\n` + vorlage.weeks.filter((w: any) => w.index >= from && w.index < from + 3)
        .map((w: any) => `- V${w.index}: ` + w.days.map((d: any) => `${DOW[d.dow]} ${d.title}: ${d.dsl}`).join(' · ')).join('\n') + '\n';
  }
  // long-term history over all activities
  const full = acts.length ? E.loadSeries(acts, z, profile, today, Math.max(1, E.daysBetween(acts[0].date, today) + 1)) : [];
  const runs = acts.filter(a => a.sport === 'run');
  const sum = (key: (a: Activity) => string) => { const o: Record<string, { km: number; n: number; h: number }> = {}; runs.forEach(a => { const k = key(a); (o[k] ||= { km: 0, n: 0, h: 0 }); o[k].km += a.distance / 1000; o[k].n++; o[k].h += a.duration / 3600; }); return o; };
  const years = sum(a => a.date.slice(0, 4)), months = sum(a => a.date.slice(0, 7));
  const monthEnd: Record<string, any> = {}; full.forEach((d: any) => { monthEnd[d.date.slice(0, 7)] = d; });
  hi += '## Umfang je Jahr\n\n| Jahr | km | Läufe | Stunden |\n|---|---|---|---|\n' + Object.entries(years).map(([y, v]) => `| ${y} | ${f1(v.km)} | ${v.n} | ${f1(v.h, 1)} |`).join('\n') + '\n\n';
  hi += '## Umfang und Fitness je Monat\n\n| Monat | km | Läufe | CTL am Monatsende |\n|---|---|---|---|\n' + Object.keys({ ...months, ...monthEnd }).sort().map(k => `| ${k} | ${f1(months[k]?.km ?? 0)} | ${months[k]?.n ?? 0} | ${f1(monthEnd[k]?.ctl)} |`).join('\n') + '\n\n';
  const vo2 = garmin?.vo2max_verlauf || [];
  if (vo2.length) hi += `## VO₂max-Verlauf (${src})\n\n` + vo2.map((p: any) => `- ${p.datum}: ${f1(p.wert, 1)}`).join('\n') + '\n\n';
  const gaps: string[] = [];
  for (let i = 1; i < runs.length; i++) { const d = E.daysBetween(runs[i - 1].date, runs[i].date); if (d >= 10) gaps.push(`- ${runs[i - 1].date} bis ${runs[i].date}: ${d} Tage ohne Lauf`); }
  if (gaps.length) hi += '## Pausen (ab 10 Tagen)\n\n' + gaps.join('\n') + '\n\n';

  // one note per race (only races found in the activities have a note and a link)
  const raceDir = vaultPath('Wettkämpfe');
  const raceFiles = new Set<string>();
  const byDate: Record<string, any> = {}; full.forEach((d: any) => { byDate[d.date] = d; });
  const raceNote = (r: any) => {
    const a = acts.find(x => x.date === r.date && x.distance === r.distance && x.duration === r.time);
    if (!a) return '';
    const name = `${r.date} ${safeFile(E.distLabel(r.distance))}`;
    const f = path.join(raceDir, name + '.md'); raceFiles.add(f);
    const before = byDate[E.isoDate(E.addDays(r.date, -1))];
    writeNote(f, { erzeugt: true, datum: r.date, distanz_m: Math.round(r.distance), zeit: E.fmtTime(r.time), pace: E.fmtPace(r.time / (r.distance / 1000)), hf: a.hr ? Math.round(a.hr) : null, ctl_davor: before ? Math.round(before.ctl) : null, tsb_davor: before ? Math.round(before.tsb) : null, aktivitaet: link(a) },
      `# Wettkampf ${E.distLabel(r.distance)} · ${r.date}\n\n${r.name ? r.name + ' · ' : ''}${E.fmtTime(r.time)} · ${E.fmtPace(r.time / (r.distance / 1000))}/km${a.hr ? ` · Ø HF ${Math.round(a.hr)}` : ''}\n\n`
      + `Form am Vortag: CTL ${f1(before?.ctl)}, TSB ${f1(before?.tsb)}\n\nAktivität ${link(a)} · Trainingswoche [[${isoWeek(r.date)}]] · [[Historie]]\n`);
    return `[[${name}]]`;
  };
  const allRaces = E.detectRaces(acts, st.perf).concat((profile.history || []).filter((h: any) => h.kind === 'race'));
  hi = hi.replace(/## Wettkämpfe\n\n[\s\S]*?\n\n/, '## Wettkämpfe\n\n' + (allRaces.length ? allRaces.map((r: any) => { const l = raceNote(r); return `- ${r.date}: ${E.distLabel(r.distance)}${r.time ? ' in ' + E.fmtTime(r.time) : ''}${r.name ? ` (${r.name})` : ''}${l ? ' ' + l : ''}`; }).join('\n') : 'Keine.') + '\n\n');
  for (const f of walkVault(raceDir)) if (!raceFiles.has(f) && readNote(f)?.data?.erzeugt) removeNote(f);

  // one note per training week, metrics in the frontmatter (all weeks)
  const byWeek: Record<string, Activity[]> = {};
  acts.forEach(a => { (byWeek[isoWeek(a.date)] ||= []).push(a); });
  const weekDir = vaultPath('Training', 'Wochen');
  const weekFiles = new Set<string>();
  const planWeek = (wk: string) => plan?.weeks?.find((w: any) => isoWeek(w.start) === wk);
  for (const [wk, list] of Object.entries(byWeek)) {
    const r = list.filter(a => a.sport === 'run');
    const km = r.reduce((s, a) => s + a.distance / 1000, 0);
    const sunday = E.isoDate(E.addDays(E.mondayOf(list[0].date), 6));
    const end = byDate[sunday < today ? sunday : today] || {};
    const load = list.reduce((s, a) => s + E.activityLoad(a, z, profile), 0);
    const pw = planWeek(wk);
    const cks = checkins.filter(c => isoWeek(c.date) === wk);
    const f = path.join(weekDir, wk + '.md'); weekFiles.add(f);
    writeNote(f, { erzeugt: true, woche: wk, von: list[0].date, bis: list[list.length - 1].date, km: Math.round(km * 10) / 10, stunden: Math.round(list.reduce((s, a) => s + a.duration, 0) / 360) / 10, laeufe: r.length,
      belastung: Math.round(load), ctl: end.ctl != null ? Math.round(end.ctl) : null, atl: end.atl != null ? Math.round(end.atl) : null, tsb: end.tsb != null ? Math.round(end.tsb) : null },
      `# Trainingswoche ${wk} (${list[0].date} bis ${list[list.length - 1].date})\n\n- ${r.length} Läufe, ${f1(km, 1)} km, ${f1(list.reduce((s, a) => s + a.duration, 0) / 3600, 1)} h gesamt\n- Fitness ${f1(end.ctl)}, Ermüdung ${f1(end.atl)}, Form ${f1(end.tsb)} am Wochenende\n`
      + (pw ? `- Planwoche [[W${String(pw.index).padStart(2, '0')} ${pw.start}]] (${pw.phaseLabel || ''})\n` : '') + (cks.length ? `- Check-ins: ${cks.map(c => `[[${c.date}]]`).join(' ')}\n` : '')
      + `\n${ACT_HEAD}\n${list.map(a => actLine(a, z, profile, links)).join('\n')}\n`);
  }
  for (const f of walkVault(weekDir)) if (!weekFiles.has(f) && readNote(f)?.data?.erzeugt) removeNote(f);

  writeBody(vaultPath('Leistung.md'), form + (vo2.length ? '\n## VO₂max-Verlauf\n\n' + vo2.map((p: any) => `- ${p.datum}: ${f1(p.wert, 1)}`).join('\n') + '\n' : ''));
  writeNote(vaultPath('Belastung.md'), { erzeugt: true, stand: today, ctl: Math.round(m.ctl ?? 0), atl: Math.round(m.atl ?? 0), tsb: Math.round(m.tsb ?? 0), acwr: m.acwr == null ? null : Math.round(m.acwr * 100) / 100,
    km_7_tage: Math.round((m.km7 ?? 0) * 10) / 10, km_woche_4wo: Math.round((m.kmWeekAvg4 ?? 0) * 10) / 10, km_woche_12wo: Math.round((m.kmWeekAvg12 ?? 0) * 10) / 10 }, bel + '\n' + ci + '\nSiehe [[Leistung]] · [[Historie]]\n');
  writeNote(vaultPath('Historie.md'), { erzeugt: true, stand: today }, hi + 'Siehe [[Leistung]] · [[Belastung]]\n');
  if (plan && readNote(vaultPath('Plan.md'))) writeBody(vaultPath('Plan.md'), planBody(plan) + '\n' + pl);
  if (single.length && readNote(vaultPath('Einzelne Einheiten.md'))) writeBody(vaultPath('Einzelne Einheiten.md'), '# Einzelne Einheiten\n\n' + (plan ? 'Siehe [[Plan]].\n' : pl));
  if (vorlage && readNote(vaultPath('Vorlage.md'))) writeBody(vaultPath('Vorlage.md'), vorlageBody(vorlage) + (vo ? '\n' + vo : ''));
  fs.rmSync(dataPath('knowledge'), { recursive: true, force: true }); // old location
  return { weeks: Object.keys(byWeek).length };
}
