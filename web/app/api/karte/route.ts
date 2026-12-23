import { NextRequest, NextResponse } from 'next/server';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

const TILES = process.env.LAUFWERK_KARTE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const WEEK = 7 * 86400;

/** One piece of the map behind a track: ?z=&x=&y=. Fetched here, so that OpenStreetMap sees neither the device nor the page.
 *  Its rules (operations.osmfoundation.org/policies/tiles): own user agent, keep tiles for 7 days, only what is being looked at */
async function handleGET(req: NextRequest) {
  const [z, x, y] = ['z', 'x', 'y'].map(k => Number(req.nextUrl.searchParams.get(k) || NaN));
  if (![z, x, y].every(Number.isInteger) || z < 3 || z > 17 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return NextResponse.json({ error: 'Ungültiger Kartenausschnitt' }, { status: 400 });
  try {
    const r = await fetch(TILES.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), { headers: { 'user-agent': 'running-training-app/1.0' }, signal: AbortSignal.timeout(10_000), cache: 'no-store' });
    if (!r.ok || !/^image\/png/.test(r.headers.get('content-type') || '')) throw new Error('HTTP ' + r.status);
    const age = Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 0);
    return new NextResponse(await r.arrayBuffer(), { headers: { 'content-type': 'image/png', 'cache-control': `private, max-age=${Math.max(WEEK, age)}` } });
  } catch { return NextResponse.json({ error: 'Karte nicht erreichbar' }, { status: 502 }); }
}

export const GET = withUser(handleGET);
