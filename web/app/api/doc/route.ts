import { NextRequest, NextResponse } from 'next/server';
import { getDoc, setDoc, deleteDoc, DOC_NAMES } from '@/lib/store';
import { rebuildKnowledge } from '@/lib/knowledge';

// Single local user. The UI addresses documents as "data/users/local/<name>".
function resolve(req: NextRequest) {
  const m = /^data\/users\/local\/([^/]+)$/.exec(req.nextUrl.searchParams.get('path') || '');
  return m && DOC_NAMES.test(m[1]) ? m[1] : null;
}
const bad = () => NextResponse.json({ error: 'Ungültiger Pfad' }, { status: 400 });

async function afterChange(name: string) {
  if (['profile', 'plan', 'checkins'].includes(name)) rebuildKnowledge();
}

export async function GET(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const data = getDoc(name);
  return NextResponse.json({ exists: data != null, data });
}
export async function PUT(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return NextResponse.json({ error: 'Objekt erwartet' }, { status: 400 });
  setDoc(name, data);
  await afterChange(name);
  return NextResponse.json({ ok: true });
}
export async function PATCH(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const cur = getDoc(name);
  if (cur == null) return NextResponse.json({ error: 'Dokument existiert nicht' }, { status: 400 });
  setDoc(name, { ...cur, ...(await req.json()) });
  await afterChange(name);
  return NextResponse.json({ ok: true });
}
export async function DELETE(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  deleteDoc(name);
  await afterChange(name);
  return NextResponse.json({ ok: true });
}
