import { NextRequest, NextResponse } from 'next/server';
import { garminActivityDetail } from '@/lib/garmin';

export const dynamic = 'force-dynamic';

/** Details einer Aktivität: ?start=<ISO-Startzeit UTC> */
export async function GET(req: NextRequest) {
  try { return NextResponse.json(await garminActivityDetail(req.nextUrl.searchParams.get('start') || '')); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
