import { NextResponse } from 'next/server';
import { garminLocalStatus, garminStatus } from '@/lib/garmin';
import { withUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

async function handleGET() {
  if (!garminLocalStatus().connected) return NextResponse.json({ ...garminLocalStatus(), ok: false, error: 'Garmin ist nicht verbunden' });
  try { return NextResponse.json({ ...garminLocalStatus(), ...(await garminStatus()) }); }
  catch (e: any) { return NextResponse.json({ ...garminLocalStatus(), ok: false, error: e.message }); }
}

export const GET = withUser(handleGET);
