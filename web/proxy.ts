import { NextRequest, NextResponse } from 'next/server';

// There is no login, so only the Laufwerk page on this computer may call the server: other websites
// (cross-site requests) and foreign host names (DNS rebinding, access over the network) are refused.
export function proxy(req: NextRequest) {
  const host = req.headers.get('host') || '', site = req.headers.get('sec-fetch-site'), origin = req.headers.get('origin');
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host) || (site && site !== 'same-origin' && site !== 'none') || (origin && origin !== `http://${host}`)) {
    return NextResponse.json({ error: 'Nicht erlaubt' }, { status: 403 });
  }
  return NextResponse.next();
}
