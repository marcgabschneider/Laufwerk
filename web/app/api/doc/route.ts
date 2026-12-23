import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getDoc, setDoc, deleteDoc, DOC_NAMES, currentUser } from '@/lib/store';
import { rebuildKnowledge } from '@/lib/knowledge';
import { withUser } from '@/lib/user';

// The UI addresses documents as "data/users/<uid>/<name>"; only the own uid is accepted.
function resolve(req: NextRequest) {
  const m = /^data\/users\/([^/]+)\/([^/]+)$/.exec(req.nextUrl.searchParams.get('path') || '');
  return m && m[1] === currentUser() && DOC_NAMES.test(m[2]) ? m[2] : null;
}
const bad = () => NextResponse.json({ error: 'Ungültiger Pfad' }, { status: 400 });

// Two devices can be open at once and each saves whole documents. The page sends the state it knows (x-stand);
// if the document has changed since, the write is refused instead of undoing the other device's work.
function stand(name: string) { const d = getDoc(name); return d == null ? 'neu' : createHash('sha1').update(JSON.stringify(d)).digest('hex'); }
const outdated = (req: NextRequest, name: string) => { const s = req.headers.get('x-stand'); return !!s && s !== stand(name); };
const conflict = () => NextResponse.json({ error: 'Auf einem anderen Gerät geändert' }, { status: 409 });
const saved = (name: string) => NextResponse.json({ ok: true }, { headers: { 'x-stand': stand(name) } });

async function afterChange(name: string) {
  if (['profile', 'plan', 'einheiten', 'checkins', 'vorlage'].includes(name)) rebuildKnowledge();
}

async function handleGET(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const now = stand(name);
  if (req.headers.get('x-stand') === now) return new NextResponse(null, { status: 204, headers: { 'x-stand': now } });
  const data = getDoc(name);
  return NextResponse.json({ exists: data != null, data }, { headers: { 'x-stand': now } });
}
async function handlePUT(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) return NextResponse.json({ error: 'Objekt erwartet' }, { status: 400 });
  if (outdated(req, name)) return conflict();
  setDoc(name, data);
  await afterChange(name);
  return saved(name);
}
async function handlePATCH(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  const cur = getDoc(name);
  if (cur == null) return NextResponse.json({ error: 'Dokument existiert nicht' }, { status: 400 });
  setDoc(name, { ...cur, ...(await req.json()) });
  await afterChange(name);
  return saved(name);
}
async function handleDELETE(req: NextRequest) {
  const name = resolve(req); if (!name) return bad();
  if (outdated(req, name)) return conflict();
  deleteDoc(name);
  await afterChange(name);
  return saved(name);
}

export const GET = withUser(handleGET);
export const PUT = withUser(handlePUT);
export const PATCH = withUser(handlePATCH);
export const DELETE = withUser(handleDELETE);
