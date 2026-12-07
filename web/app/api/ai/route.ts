import { NextRequest, NextResponse } from 'next/server';
import { chat, LlmError, Msg, webSupported } from '@/lib/llm';
import { retrieve } from '@/lib/rag';
import { renderPrompt } from '@/lib/prompts';
import { dataPath } from '@/lib/store';
import fs from 'fs';
import E from '@/lib/engine';
import { withUser } from '@/lib/auth';

/** Last plain-text user message = retrieval query */
function lastUserText(messages: Msg[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'user') continue;
    if (typeof m.content === 'string') return m.content;
    const t = m.content.filter(b => b.type === 'text').map((b: any) => b.text).join(' ');
    if (t) return t;
  }
  return '';
}

async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const mode: 'coach' | 'plan' | 'template' | 'general' = ['coach', 'plan', 'template'].includes(body.mode) ? body.mode : 'general';
  // template = read a training plan page into Laufwerk's format; web search only here (and only if asked)
  const web = mode === 'template' && !!body.web;
  const none = (note: string) => NextResponse.json({ content: [{ type: 'text', text: 'null' }], stop_reason: 'end_turn', note });
  if (web && !webSupported()) return none('Diese KI hat keine Websuche');
  const messages: Msg[] = body.messages || [];
  const text = lastUserText(messages);
  // plan prompts start with goal + athlete wishes; chat queries are the latest message
  const query = mode === 'plan' ? text.slice(0, 1500) : text.slice(-2000);
  const rag = mode === 'template' ? { context: '', sources: [] as string[], retrieval: 'none' } : await retrieve(query, mode === 'general' ? 'coach' : mode);
  const system = mode === 'template' ? renderPrompt('vorlage', '') : mode === 'general'
    ? 'Du arbeitest in der Lauftrainings-App „Laufwerk“.\n\nAthletendaten:\n\n' + rag.context
      : renderPrompt(mode === 'plan' ? 'planner' : 'coach', rag.context);
  const sys = system + (body.json ? '\n\nDie Antwort wird maschinell als JSON geparst: gib genau einen JSON-Wert aus, ohne Text davor oder danach.' : '') + (body.lastRound ? '\n\nLetzte Runde: antworte jetzt ohne Tool-Aufrufe.' : '');
  try {
    const res = await chat({ system: sys, messages, json: !!body.json, quick: body.tier === 'quick', tools: Array.isArray(body.tools) && !body.lastRound ? body.tools : undefined, maxTokens: body.json ? 16000 : 3000, web });
    // local audit log: what context went to the model
    try {
      const f = dataPath('logs', `ki-${E.isoDate(new Date())}.jsonl`);
      fs.mkdirSync(dataPath('logs'), { recursive: true });
      fs.appendFileSync(f, JSON.stringify({ t: new Date().toISOString(), mode, query: query.slice(0, 200), sources: rag.sources, retrieval: rag.retrieval, systemChars: sys.length, stop: res.stop_reason }) + '\n');
    } catch { /* logging is optional */ }
    return NextResponse.json({ ...res, sources: rag.sources });
  } catch (e: any) {
    if (web) return none('Websuche fehlgeschlagen: ' + (e?.message || 'unbekannt')); // no template, the plan is made freely
    const status = e instanceof LlmError ? e.status : 502;
    return NextResponse.json({ error: e?.message || 'KI-Fehler' }, { status: status === 401 ? 400 : status });
  }
}

export const POST = withUser(handlePOST);
