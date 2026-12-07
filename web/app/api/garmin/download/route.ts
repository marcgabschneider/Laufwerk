import { NextResponse } from 'next/server';
import { garminDownload } from '@/lib/garmin';
import { withUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Von Garmin laden: garmin-mcp synchronisiert, danach werden die Aktivitäten übernommen */
async function handlePOST() {
  try { return NextResponse.json(await garminDownload()); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

export const POST = withUser(handlePOST);
