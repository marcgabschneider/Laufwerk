/*
 * Vault eines Nutzers: Markdown-Notizen mit Frontmatter sind die Datenbank (Obsidian-kompatibel).
 *
 *   Profil.md, Leistung.md, Belastung.md, Historie.md, Plan.md, Vorlage.md
 *   Plan/W01 2026-12-01.md        Planwochen
 *   Check-ins/2026-12-06.md       ein Check-in je Tag
 *   Coach/2026-12-06 Titel.md     ein Gespräch je Notiz (Callouts)
 *   Training/2026/<Datum> <Name>.md     eine Aktivität je Notiz
 *   Training/Wochen/2026-W49.md   erzeugt; Wettkämpfe/… erzeugt
 *
 * Daten-Notizen: Frontmatter ist die Quelle, der Text darunter wird erzeugt, nur „## Notizen“ bleibt.
 * Notizen mit ungültigem Frontmatter werden gemeldet und nie überschrieben.
 */
import fs from 'fs';
import path from 'path';
import YAML from 'yaml';
import { vaultPath, writeAtomic, currentUser } from './store';
import E from './engine';

type Note = { data: any; body: string; error?: string };
const NOTES_HEAD = '## Notizen';

// ---------------------------------------------------------------- note files
const cache = new Map<string, { mtime: number; note: Note }>();
const errors = new Map<string, Map<string, string>>(); // uid -> file -> message

function parse(text: string): Note {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!m) return { data: {}, body: text };
  try {
    const data = YAML.parse(m[1]) ?? {};
    if (typeof data !== 'object' || Array.isArray(data)) return { data: {}, body: '', error: 'Frontmatter ist kein Objekt' };
    return { data, body: text.slice(m[0].length) };
  } catch (e: any) { return { data: {}, body: '', error: String(e.message || e).split('\n')[0] }; }
}

function report(file: string, msg: string | null) {
  const uid = currentUser();
  if (!errors.has(uid)) errors.set(uid, new Map());
  const rel = path.relative(vaultPath(), file);
  if (msg) { errors.get(uid)!.set(rel, msg); console.error(`[laufwerk] Notiz übersprungen (${uid}/${rel}): ${msg}`); } else errors.get(uid)!.delete(rel);
}
/** Notes of the current user with invalid frontmatter: [{ file, error }] */
export const vaultErrors = () => [...(errors.get(currentUser()) || new Map())].map(([file, error]) => ({ file, error }));

/** Read a note (cached by mtime); null when missing, { error } when the frontmatter is invalid */
export function readNote(file: string): Note | null {
  let st: fs.Stats;
  try { st = fs.statSync(file); } catch { cache.delete(file); return null; }
  const hit = cache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit.note;
  const note = parse(fs.readFileSync(file, 'utf8'));
  cache.set(file, { mtime: st.mtimeMs, note });
  report(file, note.error ? `ungültiges Frontmatter: ${note.error}` : null);
  return note;
}

const notesSection = (body: string) => { const i = body.indexOf('\n' + NOTES_HEAD); return i >= 0 ? body.slice(i + 1) : body.startsWith(NOTES_HEAD) ? body : ''; };
const clean = (v: any) => JSON.parse(JSON.stringify(v ?? {})); // drop undefined, functions

/**
 * Write a note. body undefined = keep the current text; the "## Notizen" section of the current text always stays.
 * Refuses (returns false) when the existing note has invalid frontmatter. Unchanged content is not rewritten.
 */
export function writeNote(file: string, data: any, body?: string): boolean {
  const cur = readNote(file);
  if (cur?.error) return false;
  const keep = cur ? notesSection(cur.body) : '';
  const text0 = body === undefined ? (cur?.body ?? '') : body.trimEnd() + '\n' + (keep ? '\n' + keep.trimEnd() + '\n' : '');
  const text = `---\n${YAML.stringify(clean(data), { lineWidth: 0 })}---\n${text0}`;
  try { if (fs.readFileSync(file, 'utf8') === text) return true; } catch { /* new */ }
  writeAtomic(file, text);
  return true;
}
/** Replace only the generated text of a note, keeping its frontmatter and "## Notizen" */
export function writeBody(file: string, body: string, fallbackData: any = {}) {
  const cur = readNote(file);
  if (cur?.error) return false;
  return writeNote(file, cur ? cur.data : fallbackData, body);
}
export function removeNote(file: string) { try { fs.unlinkSync(file); } catch { /* gone */ } cache.delete(file); }

function listNotes(dir: string): string[] {
  let names: string[];
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names.filter(n => n.endsWith('.md') && !n.startsWith('.')).sort().map(n => path.join(dir, n));
}
/** All notes below the vault root (without hidden folders such as .laufwerk and .obsidian) */
export function walkVault(dir = vaultPath()): string[] {
  let out: string[] = [];
  let ents: fs.Dirent[];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walkVault(p));
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

export const safeFile = (s: string) => String(s).replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Notiz';
export function isoWeek(dateStr: string) {
  const d = E.parseDate(dateStr); const t = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const w1 = new Date(t.getFullYear(), 0, 4);
  return `${t.getFullYear()}-W${String(1 + Math.round(((t.getTime() - w1.getTime()) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7)).padStart(2, '0')}`;
}
const f1 = (x: any, d = 1) => x == null || !isFinite(x) ? '–' : Number(x).toLocaleString('de-DE', { maximumFractionDigits: d });
const DOW = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

// ---------------------------------------------------------------- documents
const P = {
  profil: () => vaultPath('Profil.md'), leistung: () => vaultPath('Leistung.md'), vorlage: () => vaultPath('Vorlage.md'),
  plan: () => vaultPath('Plan.md'), planDir: () => vaultPath('Plan'), einheiten: () => vaultPath('Einzelne Einheiten.md'), kraft: () => vaultPath('Krafttraining.md'), checkins: () => vaultPath('Check-ins'),
  coach: () => vaultPath('Coach'), reviews: () => vaultPath('Rückblicke'), training: (y?: string) => y ? vaultPath('Training', y) : vaultPath('Training')
};
const weekFile = (w: any) => path.join(P.planDir(), `W${String(w.index).padStart(2, '0')} ${w.start}.md`);
export const actKey = (a: any) => a.start || `${a.date}|${a.sport}|${Math.round(a.distance || 0)}`;

function profileBody(p: any) {
  return `# Profil\n\n- Max-HF: ${p.maxHR ?? '–'} · Ruhe-HF: ${p.restHR ?? '–'}\n- Lauftage pro Woche: ${p.daysPerWeek ?? 'automatisch'} · langer Lauf: ${DOW[p.longRunDay ?? 6]}\n\n`
    + `Siehe [[Leistung]] · [[Belastung]] · [[Historie]] · [[Plan]]\n`;
}
export function planBody(plan: any) {
  return `# Plan: ${plan.goal?.name || ''}\n\n${E.distLabel(plan.goal?.distance || 0)} am ${plan.goal?.raceDate || '–'}${plan.goal?.targetTime ? `, Ziel ${E.fmtTime(plan.goal.targetTime)}` : ''} · Renntempo ${plan.rpPace ? E.fmtPace(plan.rpPace) + '/km' : '–'}\n`
    + `${plan.template ? `\nVorlage: [[Vorlage]] (${plan.template.title})\n` : ''}${plan.aiSummary ? `\n${plan.aiSummary}\n` : ''}\n## Wochen\n\n`
    + (plan.weeks || []).map((w: any) => `- [[${path.basename(weekFile(w), '.md')}]] ${w.phaseLabel || ''}${w.down ? ' (Entlastung)' : ''}${w.estKm ? ` · ${f1(w.estKm, 0)} km, ${(w.days || []).length} Läufe` : ''}`).join('\n') + '\n';
}
function kraftBody(items: any[]) {
  return '# Krafttraining\n\n## Geplantes Krafttraining\n\n' + items.map(k => `- **${DOW[E.dowMon(k.date)]} ${k.date}** ${k.title}, ${k.min} min${k.notes ? ': ' + String(k.notes).replace(/\s*\n\s*/g, '; ') : ''}`).join('\n') + '\n';
}
function weekBody(w: any) {
  return `# Woche ${w.index} · ${w.phaseLabel || ''}\n\n[[Plan]] · Trainingswoche [[${isoWeek(w.start)}]]${w.targetKm ? ` · Ziel ${f1(w.targetKm, 0)} km` : ''}\n\n`
    + ((w.days || []).map((d: any) => `- **${DOW[d.dow]} ${d.date}** ${d.title}: \`${d.dsl}\`${d.notes ? ` – ${d.notes}` : ''}`).join('\n') || 'Keine Einheiten.') + '\n';
}
export function vorlageBody(t: any) {
  return `# Vorlage: ${t.title}\n\nQuelle: ${t.source}${t.url ? ` – ${t.url}` : ''}${t.fetchedAt ? ` (abgerufen ${String(t.fetchedAt).slice(0, 10)})` : ''}\n\n`
    + (t.weeks || []).map((w: any) => `- V${w.index}: ` + (w.days || []).map((d: any) => `${DOW[d.dow]} ${d.title}: \`${d.dsl}\``).join(' · ')).join('\n') + '\n';
}
function checkinBody(c: any) {
  return `# Check-in ${c.date}\n\nTrainingswoche [[${isoWeek(c.date)}]]\n\nSchlaf ${c.sleep ?? '–'} · Müdigkeit ${c.fatigue ?? '–'} · Muskeln ${c.soreness ?? '–'} · Stress ${c.stress ?? '–'} · Motivation ${c.motivation ?? '–'}${c.pain ? ' · **Schmerzen**' : ''}\n${c.note ? `\n> ${c.note}\n` : ''}`;
}
function activityBody(a: any) {
  const run = a.sport === 'run' && a.distance > 0;
  return `# ${a.name || a.sport} · ${a.date}\n\nTrainingswoche [[${isoWeek(a.date)}]]${a.race ? ' · **Wettkampf**' : ''}\n\n`
    + `${f1(a.distance / 1000)} km · ${E.fmtTime(a.duration)}${run ? ` · ${E.fmtPace(a.duration / (a.distance / 1000))}/km` : ''}${a.hr ? ` · Ø HF ${Math.round(a.hr)}` : ''}${a.maxHr ? ` · max ${a.maxHr}` : ''}\n`;
}

// chat: one note per conversation, messages as callouts (the text is the source)
const ROLE = { user: ['question', 'Du'], assistant: ['note', 'Coach'], sys: ['warning', 'System'] } as Record<string, [string, string]>;
function chatBody(c: any) {
  return `# ${c.title || 'Chat'}\n\n` + (c.items || []).map((m: any) => {
    const [kind, who] = ROLE[m.role] || ROLE.sys;
    const head = `> [!${kind}] ${who} · ${new Date(m.t || 0).toISOString()}${m.sources?.length ? ' · Quellen: ' + m.sources.join(', ') : ''}`;
    return head + '\n' + String(m.content ?? '').split('\n').map(l => l ? '> ' + l : '>').join('\n');
  }).join('\n\n') + '\n';
}
export function parseChat(body: string) {
  const items: any[] = [];
  const re = /^> \[!(\w+)\] (Du|Coach|System) · (\S+)(?: · Quellen: (.*))?$/;
  let cur: any = null;
  for (const line of body.split('\n')) {
    const m = re.exec(line);
    if (m) { cur = { role: m[2] === 'Du' ? 'user' : m[2] === 'Coach' ? 'assistant' : 'sys', content: [], t: Date.parse(m[3]) || 0 }; if (m[4]) cur.sources = m[4].split(', '); items.push(cur); continue; }
    if (cur && line.startsWith('>')) cur.content.push(line.replace(/^> ?/, ''));
    else cur = null; // a line outside a callout ends the message
  }
  return items.map(i => ({ ...i, content: i.content.join('\n') }));
}

/** Delete notes of a folder that are no longer in the document; never touches notes with invalid frontmatter */
function prune(files: string[], keep: Set<string>, inRange: (n: Note) => boolean = () => true) {
  for (const f of files) {
    if (keep.has(f)) continue;
    const n = readNote(f);
    if (n && !n.error && inRange(n)) removeNote(f);
  }
}

export function activityYearsInVault(): string[] {
  try { return fs.readdirSync(P.training()).filter(f => /^\d{4}$/.test(f)).sort(); } catch { return []; }
}
function readActivities(year: string) {
  return listNotes(P.training(year)).map(f => ({ f, n: readNote(f) })).filter(x => x.n && !x.n.error).map(x => ({ file: x.f, a: x.n!.data }));
}

/** Activity key → note name (without .md), for wikilinks */
export function activityNoteNames() {
  const out = new Map<string, string>();
  for (const y of activityYearsInVault()) for (const x of readActivities(y)) out.set(actKey(x.a), path.basename(x.file, '.md'));
  return out;
}

export function getVaultDoc(name: string): any | null {
  const data = (f: string) => { const n = readNote(f); return n && !n.error ? n.data : null; };
  switch (name) {
    case 'profile': { const d = data(P.profil()); if (!d) return null; const { updatedAt, isDemo, ...profile } = d; return clean({ profile, updatedAt, isDemo }); }
    case 'garmin': { const d = data(P.leistung()); return d && Object.keys(d).some(k => k !== 'vo2max_verlauf') ? d : null; } // Leistung.md may exist with generated text only
    case 'vorlage': return data(P.vorlage());
    case 'einheiten': return data(P.einheiten());
    case 'kraft': return data(P.kraft());
    case 'plan': {
      const d = data(P.plan()); if (!d) return null;
      const weeks = listNotes(P.planDir()).map(f => data(f)).filter(Boolean).sort((a: any, b: any) => a.index - b.index);
      return { plan: { ...d, weeks } };
    }
    case 'checkins': {
      const items = listNotes(P.checkins()).map(f => data(f)).filter(Boolean).sort((a: any, b: any) => a.date < b.date ? -1 : 1);
      return items.length ? { items } : null;
    }
    case 'chat': {
      const chats = listNotes(P.coach()).map(f => { const n = readNote(f); return n && !n.error ? { ...n.data, items: parseChat(n.body) } : null; }).filter(Boolean);
      if (!chats.length) return null;
      chats.sort((x: any, y: any) => (x.created ?? x.updated ?? 0) - (y.created ?? y.updated ?? 0)); // creation order, as the UI keeps them
      const active = (chats.find((c: any) => c.aktiv) || chats[0]) as any;
      return { active: active.id, chats: chats.map(({ aktiv, ...c }: any) => c) };
    }
    case 'acts-index': return { years: activityYearsInVault() };
  }
  const m = /^acts-(\d{4})$/.exec(name);
  if (m) { const list = readActivities(m[1]); return list.length ? { rows: list.map(x => E.packAct(x.a)) } : null; }
  return null;
}

export function setVaultDoc(name: string, doc: any) {
  switch (name) {
    case 'profile': { const p = doc.profile || {}; writeNote(P.profil(), { ...p, updatedAt: doc.updatedAt, isDemo: doc.isDemo }, profileBody(p)); return; }
    case 'garmin': writeNote(P.leistung(), withVo2History(doc), readNote(P.leistung()) ? undefined : '# Leistung\n'); return;
    case 'vorlage': if (doc) writeNote(P.vorlage(), doc, vorlageBody(doc)); return;
    case 'einheiten': writeNote(P.einheiten(), doc, '# Einzelne Einheiten\n'); return; // sessions outside of a plan; the text comes from knowledge.ts
    case 'kraft': writeNote(P.kraft(), doc, kraftBody(doc.items || [])); return; // strength stands next to the runs, see the calendar
    case 'plan': {
      const { weeks = [], ...plan } = doc.plan || {};
      writeNote(P.plan(), plan, planBody({ ...plan, weeks }));
      const keep = new Set<string>();
      for (const w of weeks) { const f = weekFile(w); keep.add(f); writeNote(f, w, weekBody(w)); }
      prune(listNotes(P.planDir()), keep);
      return;
    }
    case 'checkins': {
      const items: any[] = doc.items || [];
      const keep = new Set<string>();
      for (const c of items) { const f = path.join(P.checkins(), `${c.date}.md`); keep.add(f); writeNote(f, c, checkinBody(c)); }
      const oldest = items.reduce((m, c) => !m || c.date < m ? c.date : m, '');
      prune(listNotes(P.checkins()), keep, n => !!oldest && n.data.date >= oldest); // the UI only sends the latest 120
      return;
    }
    case 'chat': {
      const chats: any[] = doc.chats || [];
      const byId = new Map(listNotes(P.coach()).map(f => [readNote(f)?.data?.id, f]));
      const keep = new Set<string>();
      for (const c of chats) {
        const f = byId.get(c.id) || path.join(P.coach(), `${E.isoDate(new Date(c.updated || Date.now()))} ${safeFile(c.title || 'Chat')}.md`);
        keep.add(f);
        const { items, ...meta } = c;
        writeNote(f, { ...meta, ...(c.id === doc.active ? { aktiv: true } : {}) }, chatBody(c));
      }
      const oldest = chats.reduce((m, c) => Math.min(m, c.updated || 0), Infinity);
      prune(listNotes(P.coach()), keep, n => (n.data.updated || 0) >= oldest); // the UI only sends the latest 200
      return;
    }
    case 'acts-index': return;
  }
  const rv = /^rueckblick-(.+)$/.exec(name); // written by the coach, one note per training week
  if (rv) {
    const von = E.isoDate(E.mondayOf(rv[1])), wk = isoWeek(von);
    const text = String(doc.text || '').replace(/^#+\s*/gm, '').slice(0, 4000).trim(); // no headings: stays one section
    if (text) writeNote(path.join(P.reviews(), `Rückblick ${wk}.md`), { woche: wk, von, datum: doc.datum }, `# Wochenrückblick ${wk}\n\nTrainingswoche [[${wk}]]\n\n${text}\n`);
    return;
  }
  const m = /^acts-(\d{4})$/.exec(name);
  if (m) {
    const existing = new Map(readActivities(m[1]).map(x => [actKey(x.a), x.file]));
    const keep = new Set<string>();
    for (const row of doc.rows || []) {
      const a = E.unpackAct(row);
      // a note renamed in Obsidian keeps its file: matched by the start time
      const f = existing.get(actKey(a)) || path.join(P.training(m[1]), `${a.date} ${safeFile(a.name || a.sport)} ${f1(a.distance / 1000)} km.md`);
      keep.add(f);
      writeNote(f, { ...a, woche: `[[${isoWeek(a.date)}]]` }, activityBody(a));
    }
    prune(listNotes(P.training(m[1])), keep);
  }
}

export function deleteVaultDoc(name: string) {
  if (name === 'plan') { removeNote(P.plan()); listNotes(P.planDir()).forEach(removeNote); }
  else if (name === 'einheiten') removeNote(P.einheiten());
  else if (name === 'kraft') removeNote(P.kraft());
  else if (name === 'vorlage') removeNote(P.vorlage());
  else if (name === 'profile') removeNote(P.profil());
  else if (name === 'garmin') removeNote(P.leistung());
  else if (name === 'checkins') listNotes(P.checkins()).forEach(removeNote);
  else if (name === 'chat') listNotes(P.coach()).forEach(removeNote);
  else if (name === 'rueckblicke') listNotes(P.reviews()).forEach(removeNote);
  else { const m = /^acts-(\d{4})$/.exec(name); if (m) listNotes(P.training(m[1])).forEach(removeNote); }
}

/** Garmin values keep a history of VO₂max (one point per date) for the long-term view */
function withVo2History(g: any) {
  const prev = readNote(P.leistung())?.data?.vo2max_verlauf || [];
  const list = Array.isArray(prev) ? prev.slice() : [];
  const date = String(g.vo2maxDate || g.fetchedAt || '').slice(0, 10);
  if (g.vo2max && date && !list.some((p: any) => p.datum === date)) list.push({ datum: date, wert: g.vo2max });
  const { vo2max_verlauf, ...rest } = g;
  return { ...rest, vo2max_verlauf: list };
}
