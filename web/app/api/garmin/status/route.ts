import { NextResponse } from 'next/server';
import { garminLocalStatus, garminStatus } from '@/lib/garmin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try { return NextResponse.json({ ...garminLocalStatus(), ...(await garminStatus()) }); }
  catch (e: any) { return NextResponse.json({ ...garminLocalStatus(), ok: false, error: e.message }); }
}
