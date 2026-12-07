import { NextRequest, NextResponse } from 'next/server';
import { dataPath } from '@/lib/store';
import { mergeAndStore } from '@/lib/activities';
import E from '@/lib/engine';
import fs from 'fs';
import path from 'path';
import { withUser } from '@/lib/auth';

/** Upload CSV/FIT/GPX: original goes to data/imports/, parsed activities to data/activities/ */
async function handlePOST(req: NextRequest) {
  const form = await req.formData();
  const files = form.getAll('files').filter((f): f is File => typeof f !== 'string');
  const incoming: any[] = []; const msgs: string[] = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const f of files) {
    const name = path.basename(f.name).replace(/[^\w.\-äöüÄÖÜß ]+/g, '_');
    const buf = Buffer.from(await f.arrayBuffer());
    fs.mkdirSync(dataPath('imports'), { recursive: true });
    fs.writeFileSync(dataPath('imports', `${stamp}_${name}`), buf);
    try {
      const low = name.toLowerCase();
      if (low.endsWith('.csv')) { const r = E.importCsv(buf.toString('utf8')); incoming.push(...r.activities); msgs.push(`${r.activities.length} aus ${r.format}-CSV`); }
      else if (low.endsWith('.fit')) { const r = E.decodeFitActivity(new Uint8Array(buf)); if (r.kind === 'activity') { r.activity.name = name.replace(/\.fit$/i, ''); delete r.activity.laps; incoming.push(r.activity); } }
      else if (low.endsWith('.gpx')) incoming.push(E.importGpx(buf.toString('utf8')));
      else msgs.push(`${name}: Format nicht unterstützt`);
    } catch (e: any) { msgs.push(`${name}: ${e.message}`); }
  }
  const added = incoming.length ? mergeAndStore(incoming) : 0;
  return NextResponse.json({ added, parsed: incoming.length, messages: msgs });
}

export const POST = withUser(handlePOST);
