import { NextRequest, NextResponse } from 'next/server';
import { intervalsUpload, intervalsUploadPreview } from '@/lib/intervals';
import { lang } from '@/lib/lang';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

/** Vorschau: was ein Senden anlegen, ersetzen oder entfernen würde */
async function handleGET(req: NextRequest) {
  try { const { _create, _remove, _zones, ...p } = intervalsUploadPreview(lang(req)) as any; return NextResponse.json(p); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

/** Geplante Einheiten als Workouts in den Intervals.icu-Kalender schreiben; von dort gehen sie an die Uhr */
async function handlePOST(req: NextRequest) {
  try { return NextResponse.json(await intervalsUpload(lang(req))); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

export const GET = withUser(handleGET);
export const POST = withUser(handlePOST);
