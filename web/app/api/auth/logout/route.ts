import { NextRequest, NextResponse } from 'next/server';
import { logout, cookieHeader } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const t = (/(?:^|;\s*)lw_session=([^;]+)/.exec(req.headers.get('cookie') || '') || [])[1];
  if (t) logout(t);
  const res = NextResponse.json({ ok: true });
  res.headers.set('set-cookie', cookieHeader('', req, 0));
  return res;
}
