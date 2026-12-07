import { NextRequest, NextResponse } from 'next/server';
import { garminConnect, garminMfa } from '@/lib/garmin';
import { withUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// {email, password} starts the Garmin login; {code} completes a two-factor step. Result: {} (connected) or {mfa: true}
async function handlePOST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  try {
    const r = b.code ? await garminMfa(String(b.code)) : await garminConnect(String(b.email || ''), String(b.password || ''));
    return NextResponse.json({ ok: true, ...r });
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

export const POST = withUser(handlePOST);
