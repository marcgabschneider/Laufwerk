import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import './tmpdata';
import * as S from '../lib/store';
import { owner } from '../lib/user';
import { GET as page } from '../app/route';
import { GET as docGET, PUT as docPUT } from '../app/api/doc/route';
import { GET as meGET } from '../app/api/me/route';
import { GET as quelleStatus } from '../app/api/quelle/status/route';
import { POST as importPOST } from '../app/api/import/route';
import { rebuildKnowledge } from '../lib/knowledge';
import { loadActivities } from '../lib/activities';
import { loadChunks } from '../lib/rag';

import { NextRequest } from 'next/server';
const req = (url: string, init: any = {}) => new NextRequest('http://x' + url, init) as any;
const KONTEN = path.join(S.DATA_DIR, 'konten.json');

test('opens without login, data goes to users/local', async () => {
  const html = await (await page(req('/'))).text();
  assert.match(html, /id="coach"/); assert.doesNotMatch(html, /Neu registrieren/);
  const me = await (await meGET()).json();
  assert.equal(me.uid, 'local'); assert.equal(me.connections.quelle, false);
  assert.equal((await docPUT(req('/api/doc?path=data/users/local/profile', { method: 'PUT', body: JSON.stringify({ profile: { maxHR: 190 } }) }))).status, 200);
  assert.equal((await (await docGET(req('/api/doc?path=data/users/local/profile'))).json()).data.profile.maxHR, 190);
  assert.equal((await docGET(req('/api/doc?path=data/users/andere/profile'))).status, 400);
  assert.equal((await (await (quelleStatus as any)(req('/api/quelle/status'))).json()).error, 'Intervals.icu ist nicht verbunden');
});

test('import lands in the activities and in the AI context', async () => {
  const csv = 'Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR\nRunning,2026-09-20 07:00:12,false,"Morgenlauf",12.05,800,01:02:10,148,165\n';
  const fd = new FormData(); fd.append('files', new File([csv], 'lauf.csv'));
  assert.equal((await (await (importPOST as any)(req('/api/import', { method: 'POST', body: fd }))).json()).added, 1);
  S.runAs('local', () => { rebuildKnowledge(); assert.equal(loadActivities().length, 1); assert.ok(loadChunks().some(c => /Morgenlauf/.test(c.text))); });
});

test('data from the time with accounts stays: the first account is the user', async () => {
  fs.writeFileSync(KONTEN, JSON.stringify([{ id: 'abc123', email: 'a@example.de' }, { id: 'def456', email: 'b@example.de' }]));
  S.runAs('abc123', () => S.setDoc('profile', { profile: { maxHR: 177 } }));
  const me = await (await meGET()).json();
  assert.equal(me.uid, 'abc123'); assert.doesNotMatch(JSON.stringify(me), /example\.de/);
  assert.equal((await (await docGET(req('/api/doc?path=data/users/abc123/profile'))).json()).data.profile.maxHR, 177);
  fs.writeFileSync(KONTEN, '[{"id":');
  assert.throws(owner, 'broken file: an error, not an empty Laufwerk');
  fs.rmSync(KONTEN);
});

test('proxy: only the page on this computer', async () => {
  const { proxy } = await import('../proxy');
  const r = (host: string, more = {}) => proxy({ headers: new Headers({ host, ...more }) } as any).status;
  assert.equal(r('127.0.0.1:3000'), 200);
  assert.equal(r('localhost:3000', { 'sec-fetch-site': 'same-origin', origin: 'http://localhost:3000' }), 200);
  for (const h of ['lauf.example.de', '192.168.0.5:3000', '127.0.0.1.example.de', '']) assert.equal(r(h), 403, h);
  assert.equal(r('127.0.0.1', { 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(r('127.0.0.1:3000', { origin: 'https://evil.example' }), 403);
  assert.equal(r('127.0.0.1:3000', { origin: 'null' }), 403);
  // phone over Tailscale: only the own computer name together with the own account
  const pc = 'pc.netz.ts.net', me = { 'tailscale-user-login': 'ich@example.de' };
  assert.equal(r(pc, me), 403, 'off by default');
  process.env.LAUFWERK_HANDY = pc + ' ich@example.de';
  assert.equal(r(pc, { ...me, origin: 'https://' + pc, 'sec-fetch-site': 'same-origin' }), 200);
  for (const [h, more] of [[pc, {}], [pc, { 'tailscale-user-login': 'fremd@example.de' }], ['pc2.netz.ts.net', me], [pc, { ...me, origin: 'https://evil.example' }], [pc, { ...me, 'sec-fetch-site': 'cross-site' }]] as any) assert.equal(r(h, more), 403);
  assert.equal(r('localhost:3000'), 200);
  delete process.env.LAUFWERK_HANDY;
});

test('two devices: an outdated page cannot overwrite the other one', async () => {
  const url = '/api/doc?path=data/users/local/checkins', item = (sleep: number) => JSON.stringify({ items: [{ date: '2026-09-21', sleep }] });
  const put = (body: string, stand: string) => docPUT(req(url, { method: 'PUT', body, headers: { 'x-stand': stand } }));
  const pc = (await docGET(req(url))).headers.get('x-stand')!; assert.equal(pc, 'neu');
  const first = await put(item(7), pc), phone = first.headers.get('x-stand')!; assert.equal(first.status, 200);
  assert.equal((await docGET(req(url, { headers: { 'x-stand': phone } }))).status, 204, 'nothing new');
  assert.equal((await put(item(3), phone)).status, 200);
  assert.equal((await put(item(9), phone)).status, 409);
  assert.equal((await (await docGET(req(url))).json()).data.items[0].sleep, 3);
});
