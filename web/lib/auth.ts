/*
 * Konten, Einladungen, Sitzungen und Nutzerkontext der API-Routen.
 * Dateien: data/konten.json, data/.auth/{einladungen,sitzungen}.json (Tokens nur als SHA-256-Hash).
 * Login ist immer nötig. Registrieren darf jeder (LAUFWERK_SIGNUP=invite: nur per Einladung des Betreibers).
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { DATA_DIR, runAs, writeAtomic } from './store';
import { migrateLegacy } from './migrate';
import { writeNote } from './vault';
import { vaultPath } from './store';

export type Account = { id: string; email: string; salt: string; hash: string; role: 'betreiber' | 'nutzer'; created: string; lastLogin?: string };
type Invite = { hash: string; email: string; expires: number; used?: boolean };
type Session = { hash: string; uid: string; expires: number };

const DAY = 86400000;
export const COOKIE = 'lw_session';
const file = (n: string) => path.join(DATA_DIR, n);
const read = <T>(n: string, d: T): T => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return d; } };
const write = (n: string, v: unknown) => writeAtomic(file(n), JSON.stringify(v, null, 2));
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const token = () => crypto.randomBytes(32).toString('base64url');

export const accounts = (): Account[] => read<Account[]>('konten.json', []);
export const signupOpen = () => process.env.LAUFWERK_SIGNUP !== 'invite';
const hashPw = (pw: string, salt: string) => crypto.scryptSync(pw, salt, 64).toString('hex');
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Konto.md: shown in Obsidian, never contains the password or its hash */
function writeKonto(a: Account) {
  runAs(a.id, () => writeNote(vaultPath('Konto.md'), { erzeugt: true, email: a.email, rolle: a.role, angelegt: a.created.slice(0, 10), letzte_anmeldung: (a.lastLogin || '').slice(0, 19) },
    `# Konto\n\n${a.email} · ${a.role === 'betreiber' ? 'Betreiber' : 'Nutzer'}\n\n[[Profil]]\n`));
}

export function createInvite(email: string) {
  const t = token();
  const list = read<Invite[]>('.auth/einladungen.json', []).filter(i => !i.used && i.expires > Date.now() && i.email !== email.toLowerCase());
  list.push({ hash: sha(t), email: email.toLowerCase(), expires: Date.now() + 7 * DAY });
  write('.auth/einladungen.json', list);
  return t;
}

/** New account with an empty vault; the very first account becomes operator and takes over the local vault. A known email only resets the password when `reset` (invite) */
function createAccount(email: string, password: string, reset = false): Account {
  if (password.length < 10) throw new Error('Das Passwort braucht mindestens 10 Zeichen');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Bitte eine gültige E-Mail eingeben');
  email = email.toLowerCase();
  migrateLegacy(); // old JSON data must be in users/local before the first account takes it over
  const list = accounts();
  const salt = crypto.randomBytes(16).toString('hex');
  const existing = list.find(a => a.email === email);
  if (existing && !reset) throw new Error('Diese E-Mail ist schon registriert');
  let acc: Account;
  if (existing) { Object.assign(existing, { salt, hash: hashPw(password, salt) }); acc = existing; } // new invite = reset password, vault stays
  else {
    const first = list.length === 0;
    acc = { id: crypto.randomBytes(6).toString('hex'), email, salt, hash: hashPw(password, salt), role: first ? 'betreiber' : 'nutzer', created: new Date().toISOString() };
    const local = path.join(DATA_DIR, 'users', 'local');
    if (first && fs.existsSync(local)) fs.renameSync(local, path.join(DATA_DIR, 'users', acc.id)); // the operator takes over the local vault
    list.push(acc);
  }
  write('konten.json', list);
  writeKonto(acc);
  return acc;
}

export function register(email: string, password: string): Account {
  if (!signupOpen()) throw new Error('Registrierung nur mit Einladung');
  return createAccount(email, password);
}

export function redeemInvite(t: string, password: string): Account {
  const invites = read<Invite[]>('.auth/einladungen.json', []);
  const inv = invites.find(i => same(i.hash, sha(t)));
  if (!inv || inv.used || inv.expires < Date.now()) throw new Error('Einladung ungültig oder abgelaufen');
  const acc = createAccount(inv.email, password, true);
  inv.used = true;
  write('.auth/einladungen.json', invites);
  return acc;
}

// ---- brute force brake: 5 failures in 15 min → blocked for 15 min after the last one (memory only)
const fails = new Map<string, number[]>();
const blocked = (k: string) => { const f = (fails.get(k) || []).filter(t => t > Date.now() - 15 * 60000); fails.set(k, f); return f.length >= 5; };

export function login(email: string, password: string, ip = ''): { token: string; account: Account } {
  const keys = ['e:' + email.toLowerCase(), 'i:' + ip];
  if (keys.some(blocked)) throw new Error('Zu viele Versuche, bitte später erneut versuchen');
  const acc = accounts().find(a => a.email === email.toLowerCase());
  const ok = acc ? same(hashPw(password, acc.salt), acc.hash) : (hashPw(password, 'x'.repeat(32)), false);
  if (!ok || !acc) { keys.forEach(k => fails.set(k, [...(fails.get(k) || []), Date.now()])); throw new Error('E-Mail oder Passwort falsch'); }
  keys.forEach(k => fails.delete(k));
  const t = token();
  const sessions = read<Session[]>('.auth/sitzungen.json', []).filter(s => s.expires > Date.now());
  sessions.push({ hash: sha(t), uid: acc.id, expires: Date.now() + 30 * DAY });
  write('.auth/sitzungen.json', sessions);
  acc.lastLogin = new Date().toISOString();
  write('konten.json', accounts().map(a => a.id === acc.id ? acc : a));
  writeKonto(acc);
  return { token: t, account: acc };
}

export function logout(t: string) { write('.auth/sitzungen.json', read<Session[]>('.auth/sitzungen.json', []).filter(s => !same(s.hash, sha(t)))); }

const cookieOf = (req: any) => (/(?:^|;\s*)lw_session=([^;]+)/.exec(req?.headers?.get?.('cookie') || '') || [])[1] || '';
/** The signed-in account of a request, or null */
export function sessionOf(req: any): Account | null {
  const t = cookieOf(req);
  if (!t) return null;
  const s = read<Session[]>('.auth/sitzungen.json', []).find(x => same(x.hash, sha(t)) && x.expires > Date.now());
  return s ? accounts().find(a => a.id === s.uid) || null : null;
}
export const cookieHeader = (t: string, req: any, maxAge = 30 * 86400) =>
  `${COOKIE}=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${/^https/.test(req.headers.get('x-forwarded-proto') || req.nextUrl?.protocol || '') ? '; Secure' : ''}`;

type Handler<A extends any[]> = (...args: A) => Promise<Response> | Response;
const json = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } });

/** Runs a route handler as the signed-in user; 401 without a session */
export function withUser<A extends any[]>(handler: Handler<A>, opts: { operatorOnly?: boolean } = {}): Handler<A> {
  return (...args: A) => {
    const acc = sessionOf(args[0]);
    if (!acc) return json(401, 'Nicht angemeldet');
    if (opts.operatorOnly && acc.role !== 'betreiber') return json(403, 'Nur für den Betreiber');
    return runAs(acc.id, () => handler(...args));
  };
}
/** Current account inside a handler */
export const accountOf = (req: any) => sessionOf(req);
