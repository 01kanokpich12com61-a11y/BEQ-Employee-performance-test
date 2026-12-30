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
  // Headers are matched loosely: spaces, dashes, "ที่", case and anything in brackets are ignored,
  // so "วันที่เริ่มงาน", "วันเริ่มงาน *" and "Start date" all mean the same column.
  const norm = (k) => String(k).toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/ที่/g, '').replace(/[\s\-_./*:]+/g, '').replace(/์/g, '');
  const by = new Map();
  for (const [k, v] of Object.entries(src)) if (v !== undefined && v !== null && String(v).trim() !== '' && !by.has(norm(k))) by.set(norm(k), v);
  const pick = (...keys) => {
    for (const k of keys) { const v = by.get(norm(k)); if (v !== undefined) return v; }
    return null;
  };
  const emp_code = pick('emp_code', 'รหัสพนักงาน', 'รหัส', 'code', 'Employee ID', 'Employee Code', 'Emp ID', 'ID');
  let full_name = pick('full_name', 'ชื่อ-นามสกุล', 'ชื่อสกุล', 'ชื่อพนักงาน', 'name', 'full name', 'employee name');
  if (!full_name) {
    const first = pick('ชื่อ', 'first name', 'firstname'), last = pick('นามสกุล', 'สกุล', 'last name', 'lastname', 'surname');
    full_name = [first, last].filter(Boolean).map((x) => String(x).trim()).join(' ') || null;
  }
  const startRaw = pick('start_date', 'วันเริ่มงาน', 'วันเข้างาน', 'วันเริ่มทำงาน', 'วันบรรจุ', 'Start Date', 'Hire Date', 'Join Date', 'Joining Date', 'Date Joined');
  const start_date = parseDateInput(startRaw);
  if (!emp_code) return { error: 'ไม่มีรหัสพนักงาน' };
  if (!full_name) return { error: 'ไม่มีชื่อพนักงาน' };
  if (!start_date) return { error: `วันเริ่มงานไม่ถูกต้อง (${startRaw ?? 'ว่าง'})` };
  const s = (v) => (v === null || v === undefined ? null : String(v).trim() || null);
  // คำนำหน้าชื่อ: its own column, or split off the front of the name ("นางสาวสมใจ รักงาน")
  let name_title = s(pick('name_title', 'คำนำหน้า', 'คำนำหน้าชื่อ', 'คำนำ', 'Title Name', 'Prefix', 'Name Title'));
  let nm = String(full_name).trim();
  if (!name_title && src.name_title === undefined) {
    const m = nm.match(/^(นางสาว|นาง|นาย|น\.ส\.|ดร\.|นพ\.|พญ\.|ทพญ\.|ทพ\.|Mr\.|Mrs\.|Ms\.|Miss)\s*(.+)$/);
    if (m && m[2].trim().length > 1) { name_title = m[1] === 'น.ส.' ? 'นางสาว' : m[1]; nm = m[2].trim(); }
  }
  return {
    data: {
      emp_code: String(emp_code).trim(),
      full_name: nm,
      department: s(pick('department', 'แผนก', 'ฝ่าย', 'หน่วยงาน', 'ฝ่าย/แผนก', 'Department', 'Dept')),
      position: s(pick('position', 'ตำแหน่ง', 'ตำแหน่งงาน', 'Position', 'Job Title', 'Title')),
      phone: s(pick('phone', 'เบอร์โทร', 'เบอร์โทรศัพท์', 'โทรศัพท์', 'มือถือ', 'เบอร์', 'Phone', 'Tel', 'Mobile')),
      email: s(pick('email', 'อีเมล', 'อีเมล์', 'Email', 'E-mail')),
      start_date,
      name_title,
      // ผู้บริหาร / ไม่ต้องสอบ: true, false, or undefined when the column is not in the file (keep what is saved)
      no_exam: yesNo(src.no_exam !== undefined ? src.no_exam : pick('ไม่ต้องสอบ', 'ผู้บริหาร', 'ยกเว้นสอบ', 'no exam', 'executive')),
      // หัวหน้าชั้นต้น: after probation takes the head rounds instead of the staff rounds
      is_head: headYesNo(src.is_head !== undefined ? src.is_head : pick('หัวหน้าชั้นต้น', 'หัวหน้า', 'is_head', 'head', 'supervisor')),
    },
  };
}

function headYesNo(v) {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'boolean') return v;
  return /^(1|y|yes|true|ใช่|หัวหน้า|หัวหน้าชั้นต้น|x|✓|✔)$/i.test(String(v).trim());
}

function yesNo(v) {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'boolean') return v;
  return /^(1|y|yes|true|ใช่|ไม่ต้อง|ไม่ต้องสอบ|ยกเว้น|ผู้บริหาร|x|✓|✔)$/i.test(String(v).trim());
}

export async function upsertEmployee(d) {
  const existing = await one('SELECT id FROM employees WHERE emp_code=$1', [d.emp_code]);
  if (existing) {
    await q(
      `UPDATE employees SET full_name=$2, department=$3, position=$4, phone=$5, email=$6, start_date=$7, no_exam=COALESCE($8, no_exam), name_title=COALESCE($9, name_title), is_head=COALESCE($10, is_head), updated_at=now()
        WHERE id=$1`,
      [existing.id, d.full_name, d.department, d.position, d.phone, d.email, d.start_date, d.no_exam ?? null, d.name_title, d.is_head ?? null]
    );
    if (d.no_exam) await cancelOpenExams(existing.id);
    return { id: existing.id, created: false };
  }
  const r = await one(
    `INSERT INTO employees (emp_code, full_name, department, position, phone, email, start_date, link_code, no_exam, name_title, is_head)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [d.emp_code, d.full_name, d.department, d.position, d.phone, d.email, d.start_date, await uniqueLinkCode(), !!d.no_exam, d.name_title, !!d.is_head]
  );
  return { id: r.id, created: true };
}

/** Someone marked ไม่ต้องสอบ: exams not yet opened are called off (anything started or handed in is kept). */
export async function cancelOpenExams(employeeId) {
  await q("UPDATE assignments SET status='expired' WHERE employee_id=$1 AND status IN ('pending','sent')", [employeeId]);
}
