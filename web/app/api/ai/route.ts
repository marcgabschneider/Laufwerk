import { NextRequest, NextResponse } from 'next/server';
import { chat, LlmError, Msg, webSupported } from '@/lib/llm';
import { retrieve } from '@/lib/rag';
import { renderPrompt } from '@/lib/prompts';
import { ANSWER_IN, lang, type Lang } from '@/lib/lang';
import { dataPath, vaultPath } from '@/lib/store';
import { readNote } from '@/lib/vault';
import { rebuildKnowledge } from '@/lib/knowledge';
import fs from 'fs';
import E from '@/lib/engine';
import { withUser } from '@/lib/user';
import { keepAlive, liveAnswer } from '@/lib/keepalive';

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

async function answer(body: any, l: Lang, onText?: (soFar: string) => void) {
  const mode: 'coach' | 'plan' | 'general' = ['coach', 'plan'].includes(body.mode) ? body.mode : 'general';
  const web = mode === 'coach' && !!body.web && webSupported(); // research in the chat; without web search the coach just answers without it
  const messages: Msg[] = body.messages || [];
  const text = lastUserText(messages);
  // plan prompts start with goal + athlete wishes; chat queries are the latest message
  const query = mode === 'plan' ? text.slice(0, 1500) : text.slice(-2000);
  if (readNote(vaultPath('Belastung.md'))?.data?.stand !== E.isoDate(new Date())) rebuildKnowledge(); // the notes say "today": renew them on the first question of a day
  const rag = await retrieve(query, mode === 'general' ? 'coach' : mode);
  const system = mode === 'general'
    ? 'Du arbeitest in der Lauftrainings-App „Laufwerk“.\n\nAthletendaten:\n\n' + rag.context + ANSWER_IN[l]
      : renderPrompt(mode === 'plan' ? 'planner' : 'coach', rag.context, l);
  const sys = system + (body.json ? '\n\nDie Antwort wird maschinell als JSON geparst: gib genau einen JSON-Wert aus, ohne Text davor oder danach.' : '') + (body.lastRound ? '\n\nLetzte Runde: antworte jetzt ohne Tool-Aufrufe.' : '');
  try {
    const res = await chat({ system: sys, messages, json: !!body.json, quick: body.tier === 'quick', tools: Array.isArray(body.tools) && !body.lastRound ? body.tools : undefined, maxTokens: body.json ? 16000 : 3000, web, onText });
    // local audit log: what context went to the model
    try {
      const f = dataPath('logs', `ki-${E.isoDate(new Date())}.jsonl`);
      fs.mkdirSync(dataPath('logs'), { recursive: true });
      fs.appendFileSync(f, JSON.stringify({ t: new Date().toISOString(), mode, query: query.slice(0, 200), sources: rag.sources, retrieval: rag.retrieval, systemChars: sys.length, stop: res.stop_reason }) + '\n');
    } catch { /* logging is optional */ }
    return NextResponse.json(res);
  } catch (e: any) {
    const status = e instanceof LlmError ? e.status : 502;
    return NextResponse.json({ error: e?.message || 'KI-Fehler' }, { status: status === 401 ? 400 : status });
  }
}

export const POST = withUser(async (req: NextRequest) => {
  const body = await req.json(), l = lang(req);
  return body.live ? liveAnswer(onText => answer(body, l, onText)) : keepAlive(answer(body, l));
});
