import { NextRequest, NextResponse } from 'next/server';
import { loadTemplatePage, saveTemplate } from '@/lib/template';
import { withUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Katalog-Vorlage: ?url=<Katalog-URL> -> { url, text, template? } */
async function handleGET(req: NextRequest) {
  try { return NextResponse.json(await loadTemplatePage(req.nextUrl.searchParams.get('url') || '')); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
/** Gelesene Vorlage zur URL merken: { url, template } */
async function handlePOST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  try { saveTemplate(String(b.url || ''), b.template); return NextResponse.json({ ok: true }); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

export const GET = withUser(handleGET);
export const POST = withUser(handlePOST);
