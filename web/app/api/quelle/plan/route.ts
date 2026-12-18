import { NextResponse } from 'next/server';
import { intervalsUpload, intervalsUploadPreview } from '@/lib/intervals';
import { withUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Vorschau: was ein Senden anlegen, ersetzen oder entfernen würde */
async function handleGET() {
  try { const { _create, _remove, ...p } = intervalsUploadPreview() as any; return NextResponse.json(p); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

/** Geplante Einheiten als Workouts in den Intervals.icu-Kalender schreiben; von dort gehen sie an die Uhr */
async function handlePOST() {
  try { return NextResponse.json(await intervalsUpload()); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

export const GET = withUser(handleGET);
export const POST = withUser(handlePOST);
