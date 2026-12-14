import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { one, q } from '@/lib/db';

export const SESSION_COOKIE = 'fin_session';
const MAX_AGE_DAYS = 14;

export type SessionUser = { id: number; username: string; name: string; role: 'admin' | 'agent' };

/* ---------------------------------------------------------------- passwords (scrypt) */
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string) {
  const [algo, salt, hash] = String(stored || '').split('$');
  if (algo !== 'scrypt' || !salt || !hash) return false;
  const test = scryptSync(password, salt, 64);
  const real = Buffer.from(hash, 'hex');
  return real.length === test.length && timingSafeEqual(real, test);
}

/* ---------------------------------------------------------------- users table (created automatically) */
let ensured = false;
export async function ensureUsersTable() {
  if (ensured) return;
  const exists = await one<{ t: string | null }>(`select to_regclass('fin.users')::text as t`);
  if (exists?.t) { ensured = true; return; }
  // needs CREATE rights on schema fin; with the limited crm_portal role run database/03_users_upgrade.sql once instead
  await q(`create table if not exists fin.users (
    id bigserial primary key,
    username text not null unique,
    full_name text,
    password_hash text not null,
    role text not null default 'agent' check (role in ('admin','agent')),
    active boolean not null default true,
    last_login_at timestamptz,
    created_at timestamptz not null default now())`);
  ensured = true;
}

export async function userCount() {
  await ensureUsersTable();
  const r = await one<{ n: number }>('select count(*)::int as n from fin.users');
  return r?.n || 0;
}

/* ---------------------------------------------------------------- signed session cookie */
function secret() {
  return process.env.AUTH_SECRET || 'dev-secret-change-me-dev-secret-change-me';
}
function sign(value: string) {
  return createHmac('sha256', secret()).update(value).digest('base64url');
}

export function makeSession(userId: number) {
  const payload = Buffer.from(JSON.stringify({ id: userId, t: Date.now() })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export async function setSession(userId: number) {
  (await cookies()).set(SESSION_COOKIE, makeSession(userId), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * MAX_AGE_DAYS,
  });
}

export async function currentUser(): Promise<SessionUser | null> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  let id: number;
  try {
    const p = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (Date.now() - p.t > MAX_AGE_DAYS * 86400e3) return null;
    id = Number(p.id);
  } catch {
    return null;
  }
  await ensureUsersTable();
  // re-read on every request so a deactivated user loses access at once
  const u = await one('select id, username, full_name, role, active from fin.users where id = $1', [id]);
  if (!u || !u.active) return null;
  return { id: Number(u.id), username: u.username, name: u.full_name || u.username, role: u.role };
}

export async function requireUser(): Promise<SessionUser> {
  const u = await currentUser();
  if (!u) redirect('/login');
  return u;
}

export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== 'admin') redirect('/');
  return u;
}
