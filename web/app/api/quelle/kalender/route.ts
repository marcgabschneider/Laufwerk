import { NextRequest, NextResponse } from 'next/server';
import { intervalsCalendar, intervalsDeleteEvents } from '@/lib/intervals';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

const fail = (e: any) => NextResponse.json({ error: e.message }, { status: [401, 429].includes(e.status) ? e.status : 400 });

/** Kalendereinträge in Intervals.icu: ?from=YYYY-MM-DD&to=YYYY-MM-DD */
async function handleGET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  try { return NextResponse.json({ events: await intervalsCalendar(q.get('from'), q.get('to')) }); } catch (e) { return fail(e); }
}

/** Kalendereinträge löschen: { ids: number[] } */
async function handleDELETE(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  try { return NextResponse.json(await intervalsDeleteEvents(body?.ids)); } catch (e) { return fail(e); }
}

export const GET = withUser(handleGET);
export const DELETE = withUser(handleDELETE);
