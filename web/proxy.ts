import { NextRequest, NextResponse } from 'next/server';

// There is no login, so only the Laufwerk page on this computer may call the server: other websites
// (cross-site requests) and foreign host names (DNS rebinding, access over the network) are refused.
// With `npm run handy` the own phone may call it too: LAUFWERK_HANDY = "<name of this computer in Tailscale> <account>".
// Tailscale itself sets the account header and removes one sent by the caller.
export function proxy(req: NextRequest) {
  const host = req.headers.get('host') || '', site = req.headers.get('sec-fetch-site'), origin = req.headers.get('origin');
  const [phoneHost, account] = (process.env.LAUFWERK_HANDY || '').split(' ');
  const phone = !!account && host === phoneHost && req.headers.get('tailscale-user-login') === account;
  if ((!phone && !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) || (site && site !== 'same-origin' && site !== 'none') || (origin && origin !== `${phone ? 'https' : 'http'}://${host}`)) {
    return NextResponse.json({ error: 'Nicht erlaubt' }, { status: 403 });
  }
  return NextResponse.next();
}
