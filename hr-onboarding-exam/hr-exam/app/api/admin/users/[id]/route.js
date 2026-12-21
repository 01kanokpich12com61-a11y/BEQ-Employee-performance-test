import { guardAdmin, getAdmin, hashPassword, ROLES, MANAGERS } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { ok, bad, body } from '@/lib/http';

/** Change name/role, turn an account on or off, or set a new password (signs that person out everywhere). */
export async function PATCH(req, { params }) {
  const g = await guardAdmin(); if (g) return g;
  const me = await getAdmin();
  const { id } = await params;
  const u = await one('SELECT * FROM admin_users WHERE id=$1', [Number(id)]);
  if (!u) return bad('ไม่พบผู้ใช้', 404);
  const b = await body(req);
  const name = b.display_name !== undefined ? String(b.display_name).trim().slice(0, 60) : u.display_name;
  const role = b.role !== undefined ? b.role : u.role;
  const active = b.active !== undefined ? !!b.active : u.active;
  if (!name) return bad('ใส่ชื่อที่แสดง');
  if (!ROLES[role]) return bad('เลือกบทบาท');
  if (u.id === me.id && (!active || !MANAGERS.includes(role))) return bad('ปิดหรือลดสิทธิ์บัญชีของตัวเองไม่ได้');
  let hash = u.pass_hash, bump = role !== u.role || active !== u.active;
  if (b.password !== undefined) {
    if (String(b.password).length < 8) return bad('รหัสผ่านต้องยาวอย่างน้อย 8 ตัว');
    hash = hashPassword(b.password); bump = true;
  }
  await q('UPDATE admin_users SET display_name=$2, role=$3, active=$4, pass_hash=$5, session_ver=session_ver+$6 WHERE id=$1',
    [u.id, name, role, active, hash, bump ? 1 : 0]);
  return ok();
}

export async function DELETE(_req, { params }) {
  const g = await guardAdmin(); if (g) return g;
  const me = await getAdmin();
  const { id } = await params;
  if (Number(id) === me.id) return bad('ลบบัญชีของตัวเองไม่ได้');
  await q('DELETE FROM admin_users WHERE id=$1', [Number(id)]);
  return ok();
}
