/*
 * RAG über die Markdown-Wissensbasis (data/knowledge).
 * - Chunks = Abschnitte (## …) der Markdown-Dateien
 * - Kerndokumente werden immer mitgegeben: generelle Form, aktueller Check-in,
 *   kurzfristige Belastung (letzte 7 Tage / 4 Wochen) und – für den Coach – die nächsten Einheiten
 * - Weitere Abschnitte (z. B. ältere Trainingswochen, Wettkämpfe) per BM25 + Aktualitätsbonus,
 *   optional hybrid mit Embeddings (EMBEDDING_MODEL gesetzt)
 */
import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { dataPath, readJson, writeJson } from './store';
import { embed } from './llm';

export type Chunk = { id: string; file: string; heading: string; text: string; typ: string; date: string | null };

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.md') ? [path.join(dir, e.name)] : []);
}

export function loadChunks(): Chunk[] {
  const root = dataPath('knowledge');
  const out: Chunk[] = [];
  for (const file of walk(root)) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    let text = fs.readFileSync(file, 'utf8');
    const meta: Record<string, string> = {};
    const fmm = /^---\n([\s\S]*?)\n---\n/.exec(text);
    if (fmm) { fmm[1].split('\n').forEach(l => { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }); text = text.slice(fmm[0].length); }
    const title = (/^# (.+)$/m.exec(text) || [])[1] || rel;
    const parts = text.split(/\n(?=## )/);
    parts.forEach((p, i) => {
      const heading = (/^## (.+)$/m.exec(p) || [])[1] || title;
      const body = p.replace(/^# .+\n+/, '').trim();
      if (body.length < 3) return;
      out.push({ id: `${rel}#${i}`, file: rel, heading: `${title} › ${heading}`, text: body.slice(0, 4000), typ: meta.typ || '', date: meta.von || meta.stand || null });
    });
  }
  return out;
}

const STOP = new Set('der die das und oder ein eine einer eines einem einen ich du er sie es wir ihr mit von zu im in am an auf fuer für ist sind war bin bist hat habe haben wie was wann soll sollte kann koennen können mein meine meinen mir mich dir dich nicht noch schon auch aber wenn dann als so zum zur bei nach vor ueber über unter den dem des the a to of and'.split(' '));
const SYN: Record<string, string[]> = {
  muede: ['muedigkeit', 'checkin', 'schlaf', 'tagesform'], erschoepft: ['muedigkeit', 'tagesform'], schmerz: ['schmerzen', 'checkin'],
  vo2max: ['vdot', 'vo2max', 'leistungswerte'], schwelle: ['lt2', 'lt1', 'schwelle', 'lthr'], zonen: ['zone', 'pace'],
  woche: ['woche', 'wochenumfang', 'belastung'], gestern: ['letzten', 'tage'], belastung: ['ctl', 'atl', 'tsb', 'acwr'],
  wettkampf: ['wettkampf', 'rennen', 'marathon'], plan: ['plan', 'naechste', 'einheiten'], intervalle: ['intervalle', 'z4', 'z5']
};
function norm(s: string) { return s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/₂/g, '2'); }
function stem(t: string) { return t.length > 5 ? t.replace(/(ungen|ung|en|er|es|e|n|s)$/, '') : t; }
export function tokenize(s: string) { return norm(s).split(/[^a-z0-9]+/).filter(t => t.length > 1 && !STOP.has(t)).map(stem); }

function bm25(chunks: Chunk[], query: string[]) {
  const docs = chunks.map(c => tokenize(c.heading + ' ' + c.text));
  const N = docs.length, avg = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, N);
  const df: Record<string, number> = {};
  docs.forEach(d => new Set(d).forEach(t => { df[t] = (df[t] || 0) + 1; }));
  return docs.map(d => {
    const tf: Record<string, number> = {}; d.forEach(t => { tf[t] = (tf[t] || 0) + 1; });
    return query.reduce((s, t) => {
      if (!tf[t]) return s;
      const idf = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5));
      return s + idf * (tf[t] * 2.2) / (tf[t] + 1.2 * (0.25 + 0.75 * d.length / avg));
    }, 0);
  });
}

const cos = (a: number[], b: number[]) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };

async function embedScores(chunks: Chunk[], query: string): Promise<number[] | null> {
  try {
    const cache: Record<string, number[]> = readJson('index/embeddings.json', {}) || {};
    const hash = (c: Chunk) => createHash('sha1').update(c.heading + '\n' + c.text).digest('hex');
    const missing = chunks.filter(c => !cache[hash(c)]);
    if (missing.length) {
      const vecs = await embed(missing.map(c => c.heading + '\n' + c.text));
      if (!vecs) return null;
      missing.forEach((c, i) => { cache[hash(c)] = vecs[i]; });
      const live = new Set(chunks.map(hash));
      Object.keys(cache).forEach(k => { if (!live.has(k)) delete cache[k]; });
      writeJson('index/embeddings.json', cache);
    }
    const q = await embed([query]);
    if (!q) return null;
    return chunks.map(c => cos(cache[hash(c)], q[0]));
  } catch { return null; }
}

const PINNED: Record<string, string[]> = {
  coach: ['form.md › Leistungswerte', 'form.md › Trainingszonen', 'checkin.md › Aktueller Check-in', 'belastung.md › Kennzahlen', 'belastung.md › Trainings der letzten 7 Tage', 'belastung.md › Letzte 4 Wochen', 'plan.md › Ziel', 'plan.md › Nächste 14 Tage', 'plan.md › Soll/Ist'],
  plan: ['form.md › Leistungswerte', 'form.md › Trainingszonen', 'form.md › Wettkampfprognosen', 'checkin.md › Aktueller Check-in', 'belastung.md › Kennzahlen', 'belastung.md › Trainings der letzten 7 Tage', 'belastung.md › Letzte 4 Wochen', 'historie.md › Status', 'historie.md › Wettkämpfe', 'historie.md › Wochenumfang']
};

export async function retrieve(query: string, mode: 'coach' | 'plan' | 'general', opts: { k?: number; budget?: number } = {}) {
  const chunks = loadChunks();
  const k = opts.k ?? 6, budget = opts.budget ?? 14000;
  const pinnedKeys = PINNED[mode] || PINNED.coach;
  const isPinned = (c: Chunk) => pinnedKeys.some(p => { const [f, h] = p.split(' › '); return c.file === f && c.heading.split(' › ')[1]?.startsWith(h); });
  const pinned = chunks.filter(isPinned);
  const rest = chunks.filter(c => !isPinned(c));
  let q = tokenize(query);
  q = q.concat(q.flatMap(t => (SYN[t] || []).map(stem)));
  const lex = bm25(rest, q);
  const maxLex = Math.max(...lex, 1e-9);
  const emb = q.length ? await embedScores(rest, query) : null;
  const now = Date.now();
  const scored = rest.map((c, i) => {
    let s = lex[i] / maxLex;
    if (emb) s = 0.5 * s + 0.5 * Math.max(0, emb[i]);
    if (c.typ === 'training' && c.date) s *= 1 + 0.6 * Math.exp(-(now - Date.parse(c.date)) / (21 * 86400000));
    return { c, s };
  }).filter(x => x.s > 0.05).sort((a, b) => b.s - a.s).slice(0, k);
  const picked = [...pinned.map(c => ({ c, s: 1 })), ...scored];
  let used = 0; const parts: string[] = []; const sources: string[] = [];
  for (const { c } of picked) {
    const block = `### ${c.heading}\n[Quelle: ${c.file}]\n${c.text}\n`;
    if (used + block.length > budget) continue;
    parts.push(block); used += block.length;
    if (!sources.includes(c.file)) sources.push(c.file);
  }
  return { context: parts.join('\n'), sources, retrieval: emb ? 'hybrid' : 'bm25' };
}
