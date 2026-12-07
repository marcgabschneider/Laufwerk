import { NextRequest, NextResponse } from 'next/server';
import { redeemInvite, login, cookieHeader } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  try {
    const acc = redeemInvite(String(b.token || ''), String(b.password || ''));
    const { token } = login(acc.email, String(b.password), req.headers.get('x-forwarded-for') || '');
    const res = NextResponse.json({ ok: true });
    res.headers.set('set-cookie', cookieHeader(token, req));
    return res;
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
