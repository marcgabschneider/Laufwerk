import { NextResponse } from 'next/server';
import { rebuildKnowledge } from '@/lib/knowledge';
import { loadChunks } from '@/lib/rag';
import { withUser } from '@/lib/auth';

async function handleGET() {
  const chunks = loadChunks();
  const files = [...new Set(chunks.map(c => c.file))].sort();
  return NextResponse.json({ files, chunks: chunks.length });
}
async function handlePOST() {
  const r = rebuildKnowledge();
  return NextResponse.json({ ok: true, ...r, chunks: loadChunks().length });
}

export const GET = withUser(handleGET);
export const POST = withUser(handlePOST);
