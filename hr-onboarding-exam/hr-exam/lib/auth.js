import { cache } from 'react';
import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const COOKIE = 'hr_admin';
export const SESSION_HOURS = 8;
/** Back-office roles. admin/HR/COO/CEO use every menu (only admin manages accounts); a grader sees only the exams assigned to them. */
export const ROLES = { admin: 'ผู้ดูแลระบบ', hr: 'HR', coo: 'COO', ceo: 'CEO', grader: 'หัวหน้า / ผู้ตรวจ' };
/** Reserved for the owner account whose password is ADMIN_PASSWORD in Vercel (works even with no accounts, so nobody is locked out). */
export const OWNER = 'admin';
/** Roles with full back-office rights, managing user accounts included. Only 'grader' is limited. */
export const MANAGERS = ['admin', 'hr', 'coo', 'ceo'];
export const isManager = (role) => MANAGERS.includes(role);

function secret() {
  return crypto.createHash('sha256')
    .update(`hr-session-v3|${process.env.SESSION_SECRET || ''}|${process.env.ADMIN_PASSWORD || ''}|${process.env.DATABASE_URL || ''}`)
    .digest();
}
const sign = (s) => crypto.createHmac('sha256', secret()).update(s).digest('base64url');

/** Signed session: "<userId>.<sessionVersion>.<expiry>.<signature>". User 0 is the owner account. */
export function sessionToken(uid, ver = 0) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_HOURS * 3600;
  const body = `${uid}.${ver}.${exp}`;
  return `${body}.${sign(body)}`;
}

function readToken(t) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.([\w-]+)$/.exec(t || '');
  if (!m) return null;
  const want = Buffer.from(sign(`${m[1]}.${m[2]}.${m[3]}`));
  const got = Buffer.from(m[4]);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  if (Number(m[3]) < Date.now() / 1000) return null;
  return { uid: Number(m[1]), ver: Number(m[2]) };
}

export function checkPassword(input) {
  const pw = process.env.ADMIN_PASSWORD || '';
  if (!pw) return false;
  const a = Buffer.from(String(input || ''));
  const b = Buffer.from(pw);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 32);
  return `s1$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw, stored) {
  const [v, s, h] = String(stored || '').split('$');
  if (v !== 's1' || !s || !h) return false;
  const want = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(String(pw || ''), Buffer.from(s, 'base64'), want.length);
  return crypto.timingSafeEqual(want, got);
}

/** The logged-in back-office user, or null. */
export const getAdmin = cache(async function getAdmin() {
  const t = readToken((await cookies()).get(COOKIE)?.value);
  if (!t) return null;
  if (t.uid === 0) {
    if (!process.env.ADMIN_PASSWORD) return null;
    return { id: 0, username: OWNER, name: 'ผู้ดูแลระบบหลัก', role: 'admin', owner: true };
  }
  const { one } = await import('./db');
  const u = await one('SELECT id, username, display_name, role FROM admin_users WHERE id=$1 AND active AND session_ver=$2', [t.uid, t.ver]);
  return u ? { id: u.id, username: u.username, name: u.display_name, role: u.role } : null;
});

export async function isAdmin() {
  return !!(await getAdmin());
}

/** For API routes: returns a 401 response if not logged in (403 for graders, who only grade), else null */
export async function guard() {
  const me = await getAdmin();
  if (!me) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  if (me.role === 'grader') return NextResponse.json({ error: 'บัญชีผู้ตรวจใช้ได้เฉพาะการตรวจข้อสอบ' }, { status: 403 });
  return null;
}

/** For back-office pages other than grading: send graders to their grading list. */
export async function requireFull() {
  const me = await getAdmin();
  if (me?.role === 'grader') {
    const { redirect } = await import('next/navigation');
    redirect('/admin/grading');
  }
  return me;
}

/** For API routes that only an admin may use. */
export async function guardAdmin() {
  const me = await getAdmin();
  if (!me) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  if (!isManager(me.role)) return NextResponse.json({ error: 'เฉพาะผู้ดูแลระบบ HR, COO หรือ CEO' }, { status: 403 });
  return null;
}

export function randomToken(bytes = 18) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function randomDigits(n = 6) {
  let s = '';
  for (let i = 0; i < n; i++) s += crypto.randomInt(0, 10);
  return s;
}
