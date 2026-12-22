import { NextRequest, NextResponse } from 'next/server';
import { aiJob, cancelAi, isStyle, setUpAi, useNoAi } from '@/lib/ki';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

/** Stand der Einrichtung; job = null heißt: nichts läuft */
const handleGET = () => NextResponse.json({ job: aiJob() });

/** KI wählen: { style }. Installiert und meldet im Hintergrund an, die Seite fragt den Stand ab. style „keine“ = ohne KI */
async function handlePOST(req: NextRequest) {
  const { style } = await req.json().catch(() => ({}));
  if (style === 'keine') useNoAi();
  else if (isStyle(style)) void setUpAi(style);
  else return NextResponse.json({ error: 'Unbekannte KI' }, { status: 400 });
  return NextResponse.json({ job: aiJob() });
}
function handleDELETE() { cancelAi(); return NextResponse.json({ job: null }); }

export const GET = withUser(handleGET);
export const POST = withUser(handlePOST);
export const DELETE = withUser(handleDELETE);
