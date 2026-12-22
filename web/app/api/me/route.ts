import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/store';
import { llmConfig, llmReady } from '@/lib/llm';
import { intervalsLocalStatus } from '@/lib/intervals';
import { withUser } from '@/lib/user';

async function handleGET() {
  const c = llmConfig(), q = intervalsLocalStatus();
  return NextResponse.json({
    uid: currentUser(),
    connections: { quelle: q.connected, quelleName: q.name, quelleAthlete: q.athlete, quelleLastSync: q.lastSync, quelleLastUpload: q.lastUpload },
    ai: {
      active: llmReady(), style: c.style, model: c.model, host: c.base.replace(/^https?:\/\//, '').split('/')[0]
    }
  });
}

export const GET = withUser(handleGET);
