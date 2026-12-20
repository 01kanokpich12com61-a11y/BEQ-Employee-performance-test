import { guardAdmin, hashPassword, ROLES, OWNER } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';

export async function GET() {
  const g = await guardAdmin(); if (g) return g;
  return ok({ users: await q('SELECT id, username, display_name, role, active, created_at, last_login_at FROM admin_users ORDER BY active DESC, role, display_name') });
}

export async function POST(req) {
  const g = await guardAdmin(); if (g) return g;
  const b = await body(req);
  const username = String(b.username || '').trim().toLowerCase();
  const name = String(b.display_name || '').trim().slice(0, 60);
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) return bad('ชื่อผู้ใช้ใช้ a–z, 0–9, จุด ขีด หรือขีดล่าง 3–30 ตัว');
  if (username === OWNER) return bad('ชื่อ admin สงวนไว้สำหรับรหัสหลัก ใช้ชื่ออื่น');
  if (!name) return bad('ใส่ชื่อที่แสดง');
  if (!ROLES[b.role]) return bad('เลือกบทบาท');
  if (String(b.password || '').length < 8) return bad('รหัสผ่านต้องยาวอย่างน้อย 8 ตัว');
  if (await one('SELECT 1 FROM admin_users WHERE username=$1', [username])) return bad('มีชื่อผู้ใช้นี้แล้ว');
  const u = await one(
    'INSERT INTO admin_users (username, display_name, role, pass_hash) VALUES ($1,$2,$3,$4) RETURNING id, username, display_name, role, active',
    [username, name, b.role, hashPassword(b.password)]
  );
  return ok({ user: u });
}
