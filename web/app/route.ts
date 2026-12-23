import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { lang } from '@/lib/lang';
import { withUser } from '@/lib/user';

// Serves the Laufwerk UI (built by `npm run ui` from ../frontend and ../engine), in German or English.
export const dynamic = 'force-dynamic';

export const GET = withUser((req: NextRequest) => {
  const html = fs.readFileSync(path.join(process.cwd(), 'lib/ui', lang(req) === 'en' ? 'index.en.html' : 'index.html'), 'utf8');
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
});
