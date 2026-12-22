import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/store';
import { llmConfig, llmReady } from '@/lib/llm';
import { intervalsLocalStatus } from '@/lib/intervals';
import { withUser, accountOf } from '@/lib/auth';

async function handleGET(req: Request) {
  const acc = accountOf(req)!;
  const c = llmConfig(), q = intervalsLocalStatus();
  return NextResponse.json({
    uid: currentUser(),
    connections: { quelle: q.connected, quelleName: q.name, quelleAthlete: q.athlete, quelleLastSync: q.lastSync, quelleLastUpload: q.lastUpload },
    account: { email: acc.email, role: acc.role },
    ai: {
      active: llmReady(), style: c.style, model: c.model, host: c.base.replace(/^https?:\/\//, '').split('/')[0]
    }
  });
}

export const GET = withUser(handleGET);
