import { NextResponse } from 'next/server';
import { DATA_DIR } from '@/lib/store';
import { llmConfig, llmReady } from '@/lib/llm';
import { loadChunks } from '@/lib/rag';
import { garminLocalStatus } from '@/lib/garmin';

export async function GET() {
  const c = llmConfig(), gm = garminLocalStatus();
  const chunks = loadChunks();
  return NextResponse.json({
    uid: 'local',
    dataDir: DATA_DIR,
    connections: { garmin: gm.installed, garminLastSync: gm.lastSync, garminLastUpload: gm.lastUpload },
    available: { garmin: true },
    ai: {
      active: llmReady(), style: c.style, model: c.model, host: c.base.replace(/^https?:\/\//, '').split('/')[0],
      embeddings: !!c.embedModel, knowledgeFiles: new Set(chunks.map(x => x.file)).size, knowledgeChunks: chunks.length
    }
  });
}
