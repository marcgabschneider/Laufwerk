import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import './tmpdata';
import * as S from '../lib/store';
import * as A from '../lib/auth';
import { GET as docGET, PUT as docPUT } from '../app/api/doc/route';
import { GET as meGET } from '../app/api/me/route';
import { GET as zipGET } from '../app/api/vault.zip/route';
import { GET as quelleStatus } from '../app/api/quelle/status/route';
import { POST as importPOST } from '../app/api/import/route';
import { POST as kbPOST } from '../app/api/knowledge/route';
import { loadActivities } from '../lib/activities';
import { loadChunks } from '../lib/rag';

import { NextRequest } from 'next/server';
const req = (url: string, init: any = {}, cookie = '') => new NextRequest('http://x' + url, { ...init, headers: { ...(init.headers || {}), ...(cookie ? { cookie } : {}) } }) as any;
const cookieOf = (t: string) => `lw_session=${t}`;

test('login is always required', async () => {
  assert.equal((await docGET(req('/api/doc?path=data/users/local/profile'))).status, 401);
  assert.equal((await meGET(req('/api/me'))).status, 401);
});

test('registration: new email = empty vault, first account takes over local data, duplicates and short passwords refused', async () => {
  S.runAs('local', () => S.setDoc('profile', { profile: { maxHR: 190 } }));
  assert.throws(() => A.register('kein-mail', 'langes-passwort-1'), /gültige E-Mail/);
  assert.throws(() => A.register('a@example.de', 'kurz'), /mindestens 10/);
  const first = A.register('Erste@Example.de', 'langes-passwort-1');
  assert.equal(first.role, 'betreiber');
  assert.equal(S.runAs(first.id, () => S.getDoc('profile')).profile.maxHR, 190);
  const second = A.register('zweite@example.de', 'langes-passwort-2');
  assert.equal(second.role, 'nutzer');
  assert.equal(S.runAs(second.id, () => S.getDoc('profile')), null, 'empty Laufwerk');
  assert.throws(() => A.register('erste@example.de', 'anderes-passwort-3'), /schon registriert/);
  assert.equal(A.login('erste@example.de', 'langes-passwort-1').account.id, first.id);
  process.env.LAUFWERK_SIGNUP = 'invite';
  assert.throws(() => A.register('dritte@example.de', 'langes-passwort-3'), /nur mit Einladung/);
  delete process.env.LAUFWERK_SIGNUP;
});

test('invites, login, sessions, brake, separation, own data source', async () => {
  const op = A.accounts()[0];
  const t1 = A.createInvite('neu@example.de');
  assert.throws(() => A.redeemInvite(t1, 'kurz'), /mindestens 10/);
  assert.throws(() => A.redeemInvite('falsch', 'langes-passwort-1'), /ungültig/);
  A.redeemInvite(t1, 'langes-passwort-1');
  assert.throws(() => A.redeemInvite(t1, 'langes-passwort-1'), /ungültig/); // single use
  assert.ok(fs.existsSync(path.join(S.DATA_DIR, 'users', op.id, 'Profil.md')), 'local vault taken over');
  assert.ok(!fs.existsSync(path.join(S.DATA_DIR, 'users', 'local')));
  const konto = fs.readFileSync(path.join(S.DATA_DIR, 'users', op.id, 'Konto.md'), 'utf8');
  assert.match(konto, /erste@example\.de/);
  assert.doesNotMatch(konto, new RegExp(`${op.hash.slice(0, 12)}|scrypt|salt|hash`, 'i'));

  const ben = A.redeemInvite(A.createInvite('ben@example.de'), 'ben-passwort-123');
  assert.equal(ben.role, 'nutzer');

  // no cookie → 401; with cookie → own data only
  assert.equal((await docGET(req(`/api/doc?path=data/users/${op.id}/profile`))).status, 401);
  const sOp = cookieOf(A.login('erste@example.de', 'langes-passwort-1').token), sBen = cookieOf(A.login('ben@example.de', 'ben-passwort-123').token);
  assert.equal((await (await docGET(req(`/api/doc?path=data/users/${op.id}/profile`, {}, sOp))).json()).data.profile.maxHR, 190);
  assert.equal((await docGET(req(`/api/doc?path=data/users/${op.id}/profile`, {}, sBen))).status, 400, "other user's id is refused");
  assert.equal((await (await docGET(req(`/api/doc?path=data/users/${ben.id}/profile`, {}, sBen))).json()).exists, false);
  await docPUT(req(`/api/doc?path=data/users/${ben.id}/profile`, { method: 'PUT', body: JSON.stringify({ profile: { maxHR: 177 } }) }, sBen));
  assert.equal((await (await docGET(req(`/api/doc?path=data/users/${op.id}/profile`, {}, sOp))).json()).data.profile.maxHR, 190);
  assert.equal((await (await docGET(req(`/api/doc?path=data/users/${ben.id}/profile`, {}, sBen))).json()).data.profile.maxHR, 177);

  // data source: each user has an own connection state
  assert.equal((await (await (quelleStatus as any)(req('/api/quelle/status', {}, sBen))).json()).error, 'Intervals.icu ist nicht verbunden');
  assert.equal((await (quelleStatus as any)(req('/api/quelle/status'))).status, 401);
  const me = await (await meGET(req('/api/me', {}, sBen))).json();
  assert.equal(me.uid, ben.id); assert.equal(me.connections.quelle, false); assert.equal(me.account.role, 'nutzer');

  // import and AI context (knowledge base): Ben's run lands only in Ben's vault and Ben's context
  const csv = 'Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR\nRunning,2026-09-20 07:00:12,false,"Bens Geheimlauf",12.05,800,01:02:10,148,165\n';
  const fd = new FormData(); fd.append('files', new File([csv], 'ben.csv'));
  assert.equal((await (await (importPOST as any)(req('/api/import', { method: 'POST', body: fd }, sBen))).json()).added, 1);
  assert.equal((await (importPOST as any)(req('/api/import', { method: 'POST', body: new FormData() }))).status, 401);
  assert.equal((await (kbPOST as any)(req('/api/knowledge', { method: 'POST' }, sBen))).status, 200);
  assert.equal((await (kbPOST as any)(req('/api/knowledge', { method: 'POST' }, sOp))).status, 200);
  assert.equal(S.runAs(ben.id, () => loadActivities()).length, 1);
  assert.ok(!S.runAs(op.id, () => loadActivities()).some(a => a.name === 'Bens Geheimlauf'));
  assert.ok(S.runAs(ben.id, () => loadChunks()).some(c => /Geheimlauf/.test(c.text)), "Ben's context has his run");
  assert.ok(!S.runAs(op.id, () => loadChunks()).some(c => /Geheimlauf/.test(c.text)), "other user's context does not");

  // ZIP: own notes only, no internal files
  S.runAs(op.id, () => { fs.mkdirSync(S.vaultPath('.laufwerk'), { recursive: true }); fs.writeFileSync(S.vaultPath('.laufwerk', 'intern.json'), '{}'); });
  const zres = await (zipGET as any)(req('/api/vault.zip', {}, sOp));
  assert.equal(zres.status, 200);
  const zbuf = Buffer.from(await zres.arrayBuffer()).toString('latin1');
  assert.ok(zbuf.includes('Profil.md') && zbuf.includes('Konto.md') && !zbuf.includes('intern.json'));
  assert.ok(!zbuf.includes('Geheimlauf'), "no notes of other users");
  assert.equal((await (zipGET as any)(req('/api/vault.zip'))).status, 401);

  // logout ends the session
  const t = sBen.split('=')[1]; A.logout(t);
  assert.equal((await docGET(req(`/api/doc?path=data/users/${ben.id}/profile`, {}, sBen))).status, 401);

  // brake: 5 failures, then even the right password is blocked
  for (let i = 0; i < 5; i++) assert.throws(() => A.login('ben@example.de', 'falsch', '1.2.3.4'), /falsch/);
  assert.throws(() => A.login('ben@example.de', 'ben-passwort-123', '1.2.3.4'), /Zu viele/);

  // a new invite resets the password and keeps the vault
  const again = A.redeemInvite(A.createInvite('ben@example.de'), 'neues-passwort-99');
  assert.equal(again.id, ben.id);
  assert.equal(A.accounts().length, 4);
});

test('proxy: unknown host and cross-site refused, LAUFWERK_HOSTS allowed', async () => {
  const { proxy } = await import('../proxy');
  const r = (host: string, site?: string) => proxy({ headers: new Headers({ host, ...(site ? { 'sec-fetch-site': site } : {}) }) } as any).status;
  assert.equal(r('127.0.0.1:3000'), 200);
  assert.equal(r('lauf.example.de'), 403);
  assert.equal(r('127.0.0.1', 'cross-site'), 403);
  process.env.LAUFWERK_HOSTS = 'lauf.example.de';
  assert.equal(r('lauf.example.de', 'same-origin'), 200);
  assert.equal(r('lauf.example.de', 'cross-site'), 403);
  assert.equal(r('evil.example'), 403);
});
