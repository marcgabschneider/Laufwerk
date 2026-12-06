import { NextRequest, NextResponse } from 'next/server';

// Only the Laufwerk page itself may call this server: other websites (cross-site requests)
// and foreign host names (DNS rebinding) are refused.
export function proxy(req: NextRequest) {
  const host = (req.headers.get('host') || '').replace(/:\d+$/, '');
  const site = req.headers.get('sec-fetch-site');
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(host) || (site && site !== 'same-origin' && site !== 'none')) {
    return NextResponse.json({ error: 'Nicht erlaubt' }, { status: 403 });
  }
  return NextResponse.next();
}
