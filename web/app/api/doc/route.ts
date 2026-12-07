import { NextRequest, NextResponse } from 'next/server';
import { getDoc, setDoc, deleteDoc, DOC_NAMES, currentUser } from '@/lib/store';
import { rebuildKnowledge } from '@/lib/knowledge';
import { withUser } from '@/lib/auth';

// The UI addresses documents as "data/users/<uid>/<name>"; only the signed-in user's own uid is accepted.
function resolve(req: NextRequest) {
  const m = /^data\/users\/([^/]+)\/([^/]+)$/.exec(req.nextUrl.searchParams.get('path') || '');
  return m && m[1] === currentUser() && DOC_NAMES.test(m[2]) ? m[2] : null;
}
const bad = () => NextResponse.json({ error: 'Ungültiger Pfad' }, { status: 400 });

async function afterChange(name: string) {
  if (['profile', 'plan', 'checkins', 'vorlage'].includes(name)) rebuildKnowledge();
}

async function handleGET(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const data = getDoc(name);
  return NextResponse.json({ exists: data != null, data });
}
async function handlePUT(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return NextResponse.json({ error: 'Objekt erwartet' }, { status: 400 });
  setDoc(name, data);
  await afterChange(name);
  return NextResponse.json({ ok: true });
}
async function handlePATCH(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const cur = getDoc(name);
  if (cur == null) return NextResponse.json({ error: 'Dokument existiert nicht' }, { status: 400 });
  setDoc(name, { ...cur, ...(await req.json()) });
  await afterChange(name);
  return NextResponse.json({ ok: true });
}
async function handleDELETE(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  deleteDoc(name);
  await afterChange(name);
  return NextResponse.json({ ok: true });
}

export const GET = withUser(handleGET);
export const PUT = withUser(handlePUT);
export const PATCH = withUser(handlePATCH);
export const DELETE = withUser(handleDELETE);
