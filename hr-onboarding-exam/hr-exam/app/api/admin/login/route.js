import { NextResponse } from 'next/server';
import { checkPassword, sessionToken, verifyPassword, COOKIE, OWNER, SESSION_HOURS } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { body } from '@/lib/http';

const cookie = (res, v, maxAge) => res.cookies.set(COOKIE, v, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge });
const fail = async (msg = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง') => {
  await new Promise((r) => setTimeout(r, 600));
  return NextResponse.json({ ok: false, error: msg }, { status: 401 });
};

export async function POST(req) {
  const b = await body(req);
  const username = String(b.username || '').trim().toLowerCase();
  const password = String(b.password || '');
  if (!password) return fail('ใส่รหัสผ่าน');

  let token;
  if (!username || username === OWNER) {
    // The owner account: password is ADMIN_PASSWORD in Vercel. Always works, so nobody is locked out.
    if (!process.env.ADMIN_PASSWORD) return NextResponse.json({ ok: false, error: 'ยังไม่ได้ตั้งค่า ADMIN_PASSWORD' }, { status: 500 });
    if (!checkPassword(password)) return fail(username ? undefined : 'รหัสผ่านไม่ถูกต้อง');
    token = sessionToken(0);
  } else {
    const u = await one('SELECT id, pass_hash, session_ver FROM admin_users WHERE username=$1 AND active', [username]);
    if (!u || !verifyPassword(password, u.pass_hash)) return fail();
    await q('UPDATE admin_users SET last_login_at=now() WHERE id=$1', [u.id]);
    token = sessionToken(u.id, u.session_ver);
  }
  const res = NextResponse.json({ ok: true });
  cookie(res, token, SESSION_HOURS * 3600);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  cookie(res, '', 0);
  return res;
}
