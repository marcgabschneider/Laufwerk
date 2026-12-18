import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import E from '@/lib/engine';
import { vaultPath } from '@/lib/store';
import { walkVault } from '@/lib/vault';
import { withUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Eigener Vault als ZIP: alle Notizen, ohne versteckte Ordner wie .laufwerk (Zugangsdaten, interner Zustand) */
async function handleGET() {
  const root = vaultPath();
  const files = walkVault().map(p => ({ name: path.relative(root, p).split(path.sep).join('/'), data: new Uint8Array(fs.readFileSync(p)) }));
  return new NextResponse(Buffer.from(E.zip(files)), {
    headers: { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="laufwerk-vault.zip"', 'cache-control': 'no-store' }
  });
}

export const GET = withUser(handleGET);
