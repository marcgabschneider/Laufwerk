import { NextResponse } from 'next/server';
import { garminUpload, garminUploadPreview } from '@/lib/garmin';
import { withUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Vorschau: was ein Upload anlegen, ersetzen oder entfernen würde */
async function handleGET() {
  try { const { _create, _remove, ...p } = garminUploadPreview() as any; return NextResponse.json(p); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

/** Zu Garmin hochladen: geplante Einheiten als Workouts anlegen und in den Kalender legen */
async function handlePOST() {
  try { return NextResponse.json(await garminUpload()); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

export const GET = withUser(handleGET);
export const POST = withUser(handlePOST);
