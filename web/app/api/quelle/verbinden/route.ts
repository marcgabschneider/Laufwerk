import { NextRequest, NextResponse } from 'next/server';
import { intervalsConnect, intervalsDisconnect } from '@/lib/intervals';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

/** Intervals.icu verbinden: { athleteId, key }; der Schlüssel wird geprüft und nur auf dem Server gespeichert */
async function handlePOST(req: NextRequest) {
  try { const b = await req.json().catch(() => ({})); return NextResponse.json(await intervalsConnect(b.athleteId, b.key)); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: e.status === 401 ? 401 : 400 }); }
}

/** Trennen: Schlüssel löschen, übernommene Daten bleiben */
async function handleDELETE() { intervalsDisconnect(); return NextResponse.json({ ok: true }); }

export const POST = withUser(handlePOST);
export const DELETE = withUser(handleDELETE);
