import { NextResponse } from 'next/server';
import { garminUpload, garminUploadPreview } from '@/lib/garmin';

export const dynamic = 'force-dynamic';

/** Vorschau: was ein Upload anlegen, ersetzen oder entfernen würde */
export async function GET() {
  try { const { _create, _remove, ...p } = garminUploadPreview() as any; return NextResponse.json(p); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

/** Zu Garmin hochladen: geplante Einheiten als Workouts anlegen und in den Kalender legen */
export async function POST() {
  try { return NextResponse.json(await garminUpload()); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
