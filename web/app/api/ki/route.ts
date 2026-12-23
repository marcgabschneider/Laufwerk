import { NextRequest, NextResponse } from 'next/server';
import { aiJob, cancelAi, isStyle, models, setModel, setUpAi, useNoAi } from '@/lib/ki';
import { llmConfig, llmReady } from '@/lib/llm';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

/** Stand der Einrichtung; job = null heißt: nichts läuft. ?modelle = was die verbundene KI anbietet */
async function handleGET(req: NextRequest) {
  if (!req.nextUrl.searchParams.has('modelle')) return NextResponse.json({ job: aiJob() });
  try { return NextResponse.json({ models: llmReady() ? await models(llmConfig().style) : [] }); }
  catch { return NextResponse.json({ error: 'Die Modelle lassen sich gerade nicht abrufen' }, { status: 502 }); }
}

/** KI wählen: { style }. Installiert und meldet im Hintergrund an, die Seite fragt den Stand ab. style „keine“ = ohne KI */
async function handlePOST(req: NextRequest) {
  const { style, model, effort } = await req.json().catch(() => ({}));
  if (typeof model === 'string') {
    try { if (!llmReady()) throw new Error('Keine KI verbunden'); await setModel(llmConfig().style, model, effort ?? ''); }
    catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
  }
  else if (style === 'keine') useNoAi();
  else if (isStyle(style)) void setUpAi(style);
  else return NextResponse.json({ error: 'Unbekannte KI' }, { status: 400 });
  return NextResponse.json({ job: aiJob() });
}
function handleDELETE() { cancelAi(); return NextResponse.json({ job: null }); }

export const GET = withUser(handleGET);
export const POST = withUser(handlePOST);
export const DELETE = withUser(handleDELETE);
