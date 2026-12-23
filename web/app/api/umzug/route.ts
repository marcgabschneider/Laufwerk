import { NextRequest, NextResponse } from 'next/server';
import { exportAll, importAll } from '@/lib/umzug';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

/** Umzugsdatei herunterladen */
const handleGET = () => new Response(new Uint8Array(exportAll()), { headers: { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' } });

/** Umzugsdatei übernehmen; ersetzt alle Daten des Nutzers */
async function handlePOST(req: NextRequest) {
  // shortcut: Next cuts bodies off after 10 MB; about 300 times a normal profile, raise proxyClientMaxBodySize if needed
  if (Number(req.headers.get('content-length')) > 10_000_000) return NextResponse.json({ error: 'Die Datei ist zu groß' }, { status: 413 });
  try { return NextResponse.json(await importAll(new Uint8Array(await req.arrayBuffer()))); }
  catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

export const GET = withUser(handleGET);
export const POST = withUser(handlePOST);
