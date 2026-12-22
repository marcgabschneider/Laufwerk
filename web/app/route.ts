import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { sessionOf } from '@/lib/auth';
import { loginPage } from '@/lib/loginpage';

// Serves the Laufwerk UI (built by `npm run ui` from ../frontend and ../engine).
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const page = (html: string) => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  if (!sessionOf(req)) return page(loginPage());
  const html = fs.readFileSync(path.join(process.cwd(), 'lib/ui/index.html'), 'utf8');
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
