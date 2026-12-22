import fs from 'fs';
import path from 'path';

// Serves the Laufwerk UI (built by `npm run ui` from ../frontend and ../engine).
export const dynamic = 'force-dynamic';

export function GET() {
  const html = fs.readFileSync(path.join(process.cwd(), 'lib/ui/index.html'), 'utf8');
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
