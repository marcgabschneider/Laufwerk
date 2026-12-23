import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/store';
import { llmConfig, llmReady } from '@/lib/llm';
import { choice, chosenAi } from '@/lib/ki';
import { intervalsLocalStatus } from '@/lib/intervals';
import { withUser } from '@/lib/user';

async function handleGET() {
  const c = llmConfig(), q = intervalsLocalStatus(), ki = choice();
  return NextResponse.json({
    uid: currentUser(),
    connections: { quelle: q.connected, quelleName: q.name, quelleAthlete: q.athlete, quelleLastSync: q.lastSync, quelleLastUpload: q.lastUpload },
    ai: {
      active: llmReady(), chosen: chosenAi() != null, style: c.style, model: c.model, host: c.base.replace(/^https?:\/\//, '').split('/')[0],
      picked: { model: ki?.model || '', effort: ki?.effort || '' }
    }
  });
}

export const GET = withUser(handleGET);
