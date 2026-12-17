import { NextResponse } from 'next/server';
export const ok = (data = {}) => NextResponse.json({ ok: true, ...data });
export const bad = (error, status = 400) => NextResponse.json({ ok: false, error }, { status });
export async function body(req) {
  try { return await req.json(); } catch { return {}; }
}
/** Postgres unique-violation -> friendly Thai message */
export function dbError(e) {
  if (e?.code === '23505') {
    if (String(e.detail || e.message).includes('emp_code')) return bad('รหัสพนักงานนี้มีอยู่แล้ว');
    return bad('ข้อมูลซ้ำกับที่มีอยู่แล้ว');
  }
  console.error(e);
  return bad(e?.message || 'เกิดข้อผิดพลาด', 500);
}
