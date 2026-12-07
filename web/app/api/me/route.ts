import { NextResponse } from 'next/server';
import { currentUser, vaultPath } from '@/lib/store';
import { llmConfig, llmReady } from '@/lib/llm';
import { loadChunks } from '@/lib/rag';
import { garminLocalStatus } from '@/lib/garmin';
import { withUser, accountOf } from '@/lib/auth';
import { vaultErrors } from '@/lib/vault';
import { migrationError } from '@/lib/migrate';

async function handleGET(req: Request) {
  const acc = accountOf(req)!;
  const c = llmConfig(), gm = garminLocalStatus();
  const chunks = loadChunks();
  return NextResponse.json({
    uid: currentUser(),
    dataDir: vaultPath(),
    connections: { garmin: gm.connected, garminCanConnect: gm.installed && !gm.connected, garminLastSync: gm.lastSync, garminLastUpload: gm.lastUpload },
    available: { garmin: gm.installed },
    account: { email: acc.email, role: acc.role },
    problems: [...(migrationError ? [migrationError] : []), ...vaultErrors().map(e => `${e.file}: ${e.error}`)],
    ai: {
      active: llmReady(), style: c.style, model: c.model, host: c.base.replace(/^https?:\/\//, '').split('/')[0],
      embeddings: !!c.embedModel, knowledgeFiles: new Set(chunks.map(x => x.file)).size, knowledgeChunks: chunks.length
    }
  });
}

export const GET = withUser(handleGET);
