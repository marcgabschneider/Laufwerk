/*
 * Markdown-Wissensbasis für die KI (RAG). Wird nach jeder Datenänderung neu erzeugt:
 *   knowledge/form.md          generelle Form: VO₂max-Schätzung, Schwellen, Zonen, Paces, Prognosen
 *   knowledge/belastung.md     kurzfristige Belastung: letzte 7 Tage, letzte 4 Wochen, CTL/ATL/TSB
 *   knowledge/checkin.md       aktueller Check-in + Verlauf
 *   knowledge/historie.md      Wettkämpfe, Regeneration, Pausen, Wochenumfänge
 *   knowledge/plan.md          Ziel, Phasen, nächste 14 Tage, Soll/Ist letzte 7 Tage
 *   knowledge/training/YYYY-Www.md   jede Trainingswoche mit allen Einheiten
 */
import fs from 'fs';
import { dataPath, getDoc, writeText, activityYears, readJson } from './store';
import E, { Activity } from './engine';

const f1 = (x: number | null | undefined, d = 0) => x == null || !isFinite(x) ? '–' : Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const DOW = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function isoWeek(dateStr: string) {
  const d = E.parseDate(dateStr); const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const w1 = new Date(t.getFullYear(), 0, 4);
  const wk = 1 + Math.round(((t.getTime() - w1.getTime()) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7);
  return `${t.getFullYear()}-W${String(wk).padStart(2, '0')}`;
}
const fm = (typ: string, extra: Record<string, string> = {}) => `---\ntyp: ${typ}\nstand: ${E.isoDate(new Date())}\n${Object.entries(extra).map(([k, v]) => `${k}: ${v}`).join('\n')}${Object.keys(extra).length ? '\n' : ''}---\n\n`;

function actLine(a: Activity, zones: any, profile: any) {
  const pace = a.sport === 'run' && a.distance > 0 ? E.fmtPace(a.duration / (a.distance / 1000)) + '/km' : '–';
  const z = zones && a.sport === 'run' && a.distance > 0 ? 'Z' + (E.zoneOfSpeed(zones, a.distance / a.duration) + 1) : '–';
  const load = Math.round(E.activityLoad(a, zones, profile));
  return `| ${a.date} (${DOW[E.dowMon(a.date)]}) | ${a.race ? '**Wettkampf** ' : ''}${(a.name || a.sport).replace(/\|/g, '/')} | ${a.sport} | ${f1(a.distance / 1000, 1)} | ${E.fmtTime(a.duration)} | ${pace} | ${a.hr ? Math.round(a.hr) : '–'} | ${z} | ${load} |`;
}
const ACT_HEAD = '| Datum | Einheit | Sport | km | Zeit | Pace | Ø HF | Zone (Ø) | Belastung |\n|---|---|---|---|---|---|---|---|---|';

export function rebuildKnowledge() {
  const acts: Activity[] = [];
  for (const y of activityYears()) (readJson<Activity[]>(`activities/${y}.json`) || []).forEach(a => acts.push(a));
  acts.sort((a, b) => (a.start || a.date) < (b.start || b.date) ? -1 : 1);
  const profile = getDoc('profile')?.profile ?? {};
  const plan = getDoc('plan')?.plan ?? null;
  const checkins: any[] = getDoc('checkins')?.items ?? [];
  const today = E.isoDate(new Date());
  const garmin = getDoc('garmin');
  const st = E.computeState(acts, profile, today, garmin);
  const z = st.zones, m = st.metrics, an = st.analysis;

  // form.md
  let form = fm('form') + '# Generelle Form\n\n';
  // Nutzerprofil: Angaben des Athleten (Einstellungen) + gemessene Werte aus den Aktivitäten
  const DOW = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], AV: any = { none: 'keine Zeit', little: 'wenig (≤45 min)', much: 'viel' };
  const measuredMax = acts.reduce((mx, a) => (a.maxHr || 0) > mx ? (a.maxHr as number) : mx, 0);
  const bmi = profile.heightCm && profile.weightKg ? profile.weightKg / Math.pow(profile.heightCm / 100, 2) : null;
  form += '## Nutzerprofil\n\n'
    + `- Name: ${profile.name || '–'}\n- Alter: ${profile.age ? profile.age + ' Jahre' : 'unbekannt'}\n- Größe: ${profile.heightCm ? profile.heightCm + ' cm' : 'unbekannt'}, Gewicht: ${profile.weightKg ? profile.weightKg + ' kg' : 'unbekannt'}${bmi ? `, BMI ${f1(bmi, 1)} (berechnet)` : ''}\n`
    + `- Max-HF: ${garmin?.maxHr ? garmin.maxHr + ' (Garmin)' : profile.maxHR ? profile.maxHR + ' (Angabe)' : 'nicht angegeben'}${measuredMax ? `; höchster gemessener Wert in den Aktivitäten: ${measuredMax}` : ''}${profile.age ? `; Altersformel Tanaka: ${Math.round(208 - 0.7 * profile.age)} (geschätzt)` : ''}\n`
    + `- Ruhe-HF: ${garmin?.restHr ? garmin.restHr + ' (Garmin)' : profile.restHR ? profile.restHR + ' (Angabe)' : 'unbekannt'}\n`
    + `- Lauftage/Woche: ${profile.daysPerWeek || 'nicht festgelegt'}, bevorzugter Tag für den langen Lauf: ${DOW[profile.longRunDay ?? 6]}\n`
    + `- Zeit pro Wochentag: ${Array.isArray(profile.availability) ? profile.availability.map((v: string, i: number) => `${DOW[i]} ${AV[v] || 'flexibel'}`).join(', ') : 'nicht angegeben'}\n`
    + `- Durchschnitt: ${f1(an.kmWeekAvg4)} km/Woche (4 Wo.), ${f1(an.kmWeekAvg12)} km/Woche (12 Wo.), ${f1(an.runsPerWeek8 ?? 0, 1)} Läufe/Woche (8 Wo.)\n\n`;
  if (!st.perf) form += 'Noch keine Leistungsdaten (keine Bestleistung, keine schnellen Läufe).\n';
  else {
    form += garmin
      ? `## Leistungswerte\n\n- Quelle: Garmin (Uhr/Garmin Connect, abgerufen ${String(garmin.fetchedAt || '').slice(0, 10)}): VO₂max, Laktatschwelle (Pace und HF), Max-/Ruhe-HF, HF-Zonen und Wettkampfprognosen. Pace-Zonen und CS berechnet Laufwerk daraus.\n- VO₂max (Garmin): ${f1(garmin.vo2max, 1)}${garmin.vo2maxDate ? ` (Stand ${garmin.vo2maxDate})` : ''}\n${garmin.ltDate ? `- Laktatschwelle zuletzt von Garmin bestimmt am ${garmin.ltDate}\n` : ''}- Kritische Geschwindigkeit (CS, aus Garmin-Prognosen): ${E.fmtPace(1000 / st.perf.cs)}/km\n- D′ (anaerobe Reserve über CS): ${f1(st.perf.dPrime)} m\n`
      : `## Leistungswerte\n\n- VO₂max-Schätzung (VDOT nach Daniels): ${f1(st.vdot, 1)}\n- Kritische Geschwindigkeit (CS): ${E.fmtPace(1000 / st.perf.cs)}/km\n- D′ (anaerobe Reserve über CS): ${f1(st.perf.dPrime)} m\n- Alle Leistungswerte sind aus Bestleistungen und Läufen berechnet bzw. geschätzt, nicht im Labor gemessen.\n`;
    if (z) form += `- LT1 (aerobe Schwelle): ${E.fmtPace(z.anchors.lt1Pace)}/km${z.anchors.lt1hr ? `, ca. ${z.anchors.lt1hr} bpm` : ''}\n- LT2 (anaerobe Schwelle): ${E.fmtPace(z.anchors.lt2Pace)}/km${z.anchors.lthr ? `, LTHR ${z.anchors.lthr} bpm` : ''}\n- LT1 liegt bei ${f1(z.anchors.lt1Fraction * 100)} % von CS\n`;
    form += '\n';
    if (z) form += '## Trainingszonen (Pace und Herzfrequenz)\n\n| Zone | Name | Pace /km | HF |\n|---|---|---|---|\n' + z.zones.map((q: any) => `| ${q.id} | ${q.name} | ${q.paceSlow ? E.fmtPace(q.paceFast) + '–' + E.fmtPace(q.paceSlow) : 'langsamer als ' + E.fmtPace(q.paceFast)} | ${q.hrLow ? q.hrLow + '–' + q.hrHigh : '–'} |`).join('\n') + '\n\n';
    form += '## Wettkampfprognosen\n\n' + st.predictions.map((p: any) => `- ${E.distLabel(p.distance)}: ${E.fmtTime(p.time)} (${E.fmtPace(p.time / (p.distance / 1000))}/km)`).join('\n') + '\n\n';
    form += '## Bestleistungen (Grundlage der Werte)\n\n' + st.efforts.map((e: any) => `- ${e.date || '–'}: ${E.distLabel(e.distance)} in ${E.fmtTime(e.time)} (${e.source === 'activity' ? 'aus Aktivitäten' : e.source === 'garmin' ? 'Garmin-Prognose' : 'manuell'})`).join('\n') + '\n';
  }
  // belastung.md
  const last7 = acts.filter(a => a.date > E.isoDate(E.addDays(today, -7)) && a.date <= today);
  const last28 = st.weekly.slice(-4);
  let bel = fm('belastung') + '# Kurzfristige Belastung\n\n';
  bel += `## Kennzahlen heute (${today})\n\n- Fitness CTL (42 Tage): ${f1(m.ctl)}\n- Ermüdung ATL (7 Tage): ${f1(m.atl)}\n- Form TSB: ${f1(m.tsb)}\n- Akut:chronisch (ACWR): ${m.acwr == null ? '–' : f1(m.acwr, 2)}\n- Monotonie (7 Tage): ${f1(m.monotony, 2)}\n- Laufkilometer letzte 7 Tage: ${f1(m.km7, 1)}; Ø 4 Wochen: ${f1(m.kmWeekAvg4, 1)}; Ø 12 Wochen: ${f1(m.kmWeekAvg12, 1)}\n\n`;
  bel += '## Trainings der letzten 7 Tage\n\n' + (last7.length ? ACT_HEAD + '\n' + last7.map(a => actLine(a, z, profile)).join('\n') : 'Keine Aktivitäten.') + '\n\n';
  bel += '## Letzte 4 Wochen\n\n| Woche ab | km | Stunden | Läufe | längster Lauf km |\n|---|---|---|---|---|\n' + last28.map((w: any) => `| ${w.week} | ${f1(w.km, 1)} | ${f1(w.hours, 1)} | ${w.runs} | ${f1(w.longest, 1)} |`).join('\n') + '\n\n';
  bel += '## Tagesbelastung letzte 14 Tage\n\n' + st.series.slice(-14).map((d: any) => `- ${d.date}: Belastung ${Math.round(d.load)}, CTL ${f1(d.ctl)}, ATL ${f1(d.atl)}, TSB ${f1(d.tsb)}`).join('\n') + '\n';
  if (st.dist && st.dist.totalSec > 60) bel += `\n## Intensitätsverteilung 28 Tage (nach Ø-Pace)\n\n${st.dist.share.map((s: number, i: number) => `Z${i + 1} ${Math.round(s * 100)} %`).join(', ')}\n`;
  // checkin.md
  const ck = checkins[checkins.length - 1];
  let ci = fm('checkin') + '# Check-in\n\n';
  if (!ck) ci += 'Noch kein Check-in.\n';
  else {
    const r = E.readiness(ck, m, profile.restHR);
    ci += `## Aktueller Check-in (${ck.date}${ck.date === today ? ', heute' : ''})\n\n- Schlaf: ${ck.sleep}/5\n- Müdigkeit: ${ck.fatigue}/5 (5 = platt)\n- Beine/Muskelkater: ${ck.soreness}/5 (5 = schwer)\n- Stress: ${ck.stress}/5\n- Motivation: ${ck.motivation}/5\n- Schmerzen: ${ck.pain ? 'ja' : 'nein'}\n${ck.rhr ? `- Ruhepuls: ${ck.rhr}\n` : ''}${ck.note ? `- Notiz: ${ck.note}\n` : ''}- Tagesform: ${r.score}/100 (${r.level === 'go' ? 'bereit' : r.level === 'caution' ? 'vorsichtig' : 'erholen'})${r.why.length ? ' – ' + r.why.join(', ') : ''}\n\n`;
    ci += '## Verlauf\n\n' + checkins.slice(-14, -1).reverse().map(c => `- ${c.date}: Schlaf ${c.sleep}, Müdigkeit ${c.fatigue}, Beine ${c.soreness}, Stress ${c.stress}, Motivation ${c.motivation}${c.pain ? ', Schmerzen' : ''}${c.note ? ` – ${c.note}` : ''}`).join('\n') + '\n';
  }
  // historie.md
  let hi = fm('historie') + '# Trainingshistorie\n\n## Status\n\n';
  hi += `- Letzter Wettkampf: ${an.lastRace ? `${E.distLabel(an.lastRace.distance)} am ${an.lastRace.date}${an.lastRace.time ? ' in ' + E.fmtTime(an.lastRace.time) : ''} (vor ${an.daysSinceRace} Tagen)` : 'keiner erkannt'}\n- Offene Regeneration: ${an.recoveryRemaining} Tage\n- Frischer Trainingsblock: ${an.recentBlock ? 'ja' : 'nein'}\n- Trainingspause/Detraining: ${an.detrained ? 'ja' : 'nein'}\n- Letzter Lauf vor ${an.gapDays ?? '–'} Tagen, längste Pause (6 Wochen): ${an.longestGap42} Tage\n- CTL ${f1(an.ctl)} von max. ${f1(an.peakCtl90)} in 90 Tagen\n\n`;
  const races = E.detectRaces(acts, st.perf).concat((profile.history || []).filter((h: any) => h.kind === 'race'));
  hi += '## Wettkämpfe\n\n' + (races.length ? races.map((r: any) => `- ${r.date}: ${E.distLabel(r.distance)}${r.time ? ' in ' + E.fmtTime(r.time) : ''}${r.name ? ` (${r.name})` : ''}`).join('\n') : 'Keine.') + '\n\n';
  const plans = (profile.history || []).filter((h: any) => h.kind === 'plan');
  if (plans.length) hi += '## Abgeschlossene Pläne\n\n' + plans.map((p: any) => `- ${p.date}: ${E.distLabel(p.distance)}`).join('\n') + '\n\n';
  hi += '## Wochenumfang 16 Wochen\n\n' + st.weekly.map((w: any) => `- ${w.week}: ${f1(w.km, 1)} km, ${w.runs} Läufe, längster ${f1(w.longest, 1)} km`).join('\n') + '\n';
  // plan.md
  let pl = fm('plan') + '# Trainingsplan\n\n';
  if (!plan) pl += 'Kein aktiver Plan.\n';
  else {
    pl += `## Ziel\n\n- ${plan.goal.name}: ${E.distLabel(plan.goal.distance)} am ${plan.goal.raceDate}${plan.goal.targetTime ? `, Zielzeit ${E.fmtTime(plan.goal.targetTime)}` : ''}\n- Renntempo: ${E.fmtPace(plan.rpPace)}/km\n- Phasen: ${plan.skeleton.phases.map((p: any) => `${p.name} ${p.weeks} Wo.`).join(', ')}\n\n`;
    const all = plan.weeks.flatMap((w: any) => w.days.map((d: any) => ({ ...d, phase: w.phaseLabel, week: w.index })));
    const next = all.filter((d: any) => d.date >= today && d.date <= E.isoDate(E.addDays(today, 14)));
    pl += '## Nächste 14 Tage\n\n' + (next.length ? next.map((d: any) => `- ${d.date} (${DOW[d.dow]}, Woche ${d.week}, ${d.phase}): **${d.title}** – ${E.describeWorkout(d.dsl, z, plan.rpPace).join('; ')} (≈${d.estKm} km, ${d.estMin} min)`).join('\n') : 'Keine Einheiten.') + '\n\n';
    const past = all.filter((d: any) => d.date < today && d.date >= E.isoDate(E.addDays(today, -7)));
    pl += '## Soll/Ist letzte 7 Tage\n\n' + (past.length ? past.map((d: any) => { const done = acts.filter(a => a.date === d.date && a.sport === 'run'); return `- ${d.date}: geplant ${d.title} (≈${d.estKm} km) → ${done.length ? done.map(a => `gelaufen ${f1(a.distance / 1000, 1)} km in ${E.fmtTime(a.duration)}`).join(', ') : 'nicht gelaufen'}`; }).join('\n') : 'Keine geplanten Einheiten.') + '\n';
  }
  // training weeks
  const byWeek: Record<string, Activity[]> = {};
  acts.filter(a => a.date >= E.isoDate(E.addDays(today, -365))).forEach(a => { (byWeek[isoWeek(a.date)] ||= []).push(a); });
  const dir = dataPath('knowledge', 'training');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const [wk, list] of Object.entries(byWeek)) {
    const runs = list.filter(a => a.sport === 'run');
    const km = runs.reduce((s, a) => s + a.distance / 1000, 0);
    writeText(`knowledge/training/${wk}.md`, fm('training', { woche: wk, von: list[0].date, bis: list[list.length - 1].date }) +
      `# Trainingswoche ${wk} (${list[0].date} bis ${list[list.length - 1].date})\n\n- ${runs.length} Läufe, ${f1(km, 1)} km, ${f1(list.reduce((s, a) => s + a.duration, 0) / 3600, 1)} h gesamt\n\n${ACT_HEAD}\n${list.map(a => actLine(a, z, profile)).join('\n')}\n`);
  }
  writeText('knowledge/form.md', form);
  writeText('knowledge/belastung.md', bel);
  writeText('knowledge/checkin.md', ci);
  writeText('knowledge/historie.md', hi);
  writeText('knowledge/plan.md', pl);
  return { weeks: Object.keys(byWeek).length };
}
