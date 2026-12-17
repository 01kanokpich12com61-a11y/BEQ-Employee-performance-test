import { NextResponse } from 'next/server';
import { checkPassword, adminToken, COOKIE } from '@/lib/auth';
import { body } from '@/lib/http';

export async function POST(req) {
  const { password } = await body(req);
  if (!process.env.ADMIN_PASSWORD) return NextResponse.json({ ok: false, error: 'ยังไม่ได้ตั้งค่า ADMIN_PASSWORD' }, { status: 500 });
  if (!checkPassword(password)) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ ok: false, error: 'รหัสผ่านไม่ถูกต้อง' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, adminToken(), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 12 });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
}
