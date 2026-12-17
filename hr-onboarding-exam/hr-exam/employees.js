import { q, one } from './db';
import { randomDigits } from './auth';
import { parseDateInput } from './util';

export async function uniqueLinkCode() {
  for (let i = 0; i < 20; i++) {
    const c = randomDigits(6);
    if (!(await one('SELECT 1 FROM employees WHERE link_code=$1', [c]))) return c;
  }
  throw new Error('สร้างรหัสผูก LINE ไม่สำเร็จ');
}

/** Normalise + validate one employee record. Returns {data} or {error}. */
export function cleanEmployee(src) {
  const pick = (...keys) => {
    for (const k of keys) {
      if (src[k] !== undefined && src[k] !== null && String(src[k]).trim() !== '') return src[k];
    }
    return null;
  };
  const emp_code = pick('emp_code', 'รหัสพนักงาน', 'code', 'Employee ID');
  const full_name = pick('full_name', 'ชื่อ-นามสกุล', 'ชื่อ', 'name', 'Name');
  const startRaw = pick('start_date', 'วันเริ่มงาน', 'Start Date');
  const start_date = parseDateInput(startRaw);
  if (!emp_code) return { error: 'ไม่มีรหัสพนักงาน' };
  if (!full_name) return { error: 'ไม่มีชื่อพนักงาน' };
  if (!start_date) return { error: `วันเริ่มงานไม่ถูกต้อง (${startRaw ?? 'ว่าง'})` };
  const s = (v) => (v === null || v === undefined ? null : String(v).trim() || null);
  return {
    data: {
      emp_code: String(emp_code).trim(),
      full_name: String(full_name).trim(),
      department: s(pick('department', 'แผนก', 'ฝ่าย', 'Department')),
      position: s(pick('position', 'ตำแหน่ง', 'Position')),
      phone: s(pick('phone', 'เบอร์โทร', 'โทรศัพท์', 'Phone')),
      email: s(pick('email', 'อีเมล', 'Email')),
      start_date,
    },
  };
}

export async function upsertEmployee(d) {
  const existing = await one('SELECT id FROM employees WHERE emp_code=$1', [d.emp_code]);
  if (existing) {
    await q(
      `UPDATE employees SET full_name=$2, department=$3, position=$4, phone=$5, email=$6, start_date=$7, updated_at=now()
        WHERE id=$1`,
      [existing.id, d.full_name, d.department, d.position, d.phone, d.email, d.start_date]
    );
    return { id: existing.id, created: false };
  }
  const r = await one(
    `INSERT INTO employees (emp_code, full_name, department, position, phone, email, start_date, link_code)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [d.emp_code, d.full_name, d.department, d.position, d.phone, d.email, d.start_date, await uniqueLinkCode()]
  );
  return { id: r.id, created: true };
}
