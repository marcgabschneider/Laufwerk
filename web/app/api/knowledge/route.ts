import { NextResponse } from 'next/server';
import { rebuildKnowledge } from '@/lib/knowledge';
import { loadChunks } from '@/lib/rag';

export async function GET() {
  const chunks = loadChunks();
  const files = [...new Set(chunks.map(c => c.file))].sort();
  return NextResponse.json({ files, chunks: chunks.length });
}
export async function POST() {
  const r = rebuildKnowledge();
  return NextResponse.json({ ok: true, ...r, chunks: loadChunks().length });
}
