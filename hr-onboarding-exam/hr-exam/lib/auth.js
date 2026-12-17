import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const COOKIE = 'hr_admin';

export function adminToken() {
  const pw = process.env.ADMIN_PASSWORD || '';
  return crypto.createHmac('sha256', pw).update('hr-admin-v2').digest('hex');
}

export function checkPassword(input) {
  const pw = process.env.ADMIN_PASSWORD || '';
  if (!pw) return false;
  const a = Buffer.from(String(input || ''));
  const b = Buffer.from(pw);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function isAdmin() {
  if (!process.env.ADMIN_PASSWORD) return false;
  const c = (await cookies()).get(COOKIE)?.value;
  if (!c) return false;
  const t = adminToken();
  return c.length === t.length && crypto.timingSafeEqual(Buffer.from(c), Buffer.from(t));
}

/** For API routes: returns a 401 response if not logged in, else null */
export async function guard() {
  if (await isAdmin()) return null;
  return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
}

export function randomToken(bytes = 18) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function randomDigits(n = 6) {
  let s = '';
  for (let i = 0; i < n; i++) s += crypto.randomInt(0, 10);
  return s;
}
