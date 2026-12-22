import { NextResponse } from 'next/server';
import { intervalsLocalStatus } from '@/lib/intervals';
import { withUser } from '@/lib/user';

export const dynamic = 'force-dynamic';

async function handleGET() {
  const s = intervalsLocalStatus();
  return NextResponse.json(s.connected ? { ...s, ok: true } : { ...s, ok: false, error: 'Intervals.icu ist nicht verbunden' });
}

export const GET = withUser(handleGET);
