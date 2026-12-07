import { NextRequest } from 'next/server';
import { loginPage } from '@/lib/loginpage';

export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest) {
  return new Response(loginPage(req.nextUrl.searchParams.get('token') || ''), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
