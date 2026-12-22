import { NextRequest, NextResponse } from 'next/server';
import { intervalsActivityDetail } from '@/lib/intervals';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

/** Details einer Aktivität: ?start=<ISO-Startzeit UTC> */
async function handleGET(req: NextRequest) {
  try { return NextResponse.json(await intervalsActivityDetail(req.nextUrl.searchParams.get('start') || '')); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: e.status === 404 ? 404 : 400 }); }
}

export const GET = withUser(handleGET);
