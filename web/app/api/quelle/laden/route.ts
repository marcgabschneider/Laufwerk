import { NextResponse } from 'next/server';
import { intervalsDownload } from '@/lib/intervals';
import { withUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Aktivitäten und Leistungswerte von Intervals.icu übernehmen */
async function handlePOST() {
  try { return NextResponse.json(await intervalsDownload()); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

export const POST = withUser(handlePOST);
