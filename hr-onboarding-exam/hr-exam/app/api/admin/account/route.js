import { getAdmin, verifyPassword, hashPassword, sessionToken, COOKIE, SESSION_HOURS } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';
import { NextResponse } from 'next/server';

/** Change my own password. Other sessions of mine are signed out; this one stays signed in. */
export async function POST(req) {
  const me = await getAdmin();
  if (!me) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  if (me.owner) return bad('รหัสหลักเปลี่ยนที่ Vercel → Settings → Environment Variables → ADMIN_PASSWORD');
  const b = await body(req);
  const u = await one('SELECT pass_hash, session_ver FROM admin_users WHERE id=$1', [me.id]);
  if (!verifyPassword(b.current, u.pass_hash)) return bad('รหัสผ่านปัจจุบันไม่ถูกต้อง');
  if (String(b.next || '').length < 8) return bad('รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัว');
  await q('UPDATE admin_users SET pass_hash=$2, session_ver=session_ver+1 WHERE id=$1', [me.id, hashPassword(b.next)]);
  const res = ok();
  res.cookies.set(COOKIE, sessionToken(me.id, u.session_ver + 1), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: SESSION_HOURS * 3600 });
  return res;
}
