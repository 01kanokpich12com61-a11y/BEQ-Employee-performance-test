import { q, one, sql, seedDepartmentExams } from './db';
import { deptKey } from './schedule';
import { monthsToDay, dayToMonths, stageLabel } from './stage';

export async function listDepartments() {
  return q('SELECT id, name FROM departments ORDER BY name');
}

export async function createDepartment(raw) {
  const name = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('กรอกชื่อแผนก');
  if (name.length > 80) throw new Error('ชื่อแผนกยาวเกินไป');
  const all = await listDepartments();
  const same = all.find((d) => deptKey(d.name) === deptKey(name));
  if (same) throw new Error(`มีแผนก "${same.name}" อยู่แล้ว`);
  const d = await one('INSERT INTO departments (name) VALUES ($1) RETURNING id, name', [name]);
  await seedDepartmentExams(sql(), name);
  return d;
}

/** Rename a department, its exams, and the employees recorded under the old name. */
export async function renameDepartment(id, raw) {
  const name = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('กรอกชื่อแผนก');
  const d = await one('SELECT id, name FROM departments WHERE id=$1', [id]);
  if (!d) throw new Error('ไม่พบแผนก');
  const all = await listDepartments();
  const clash = all.find((x) => x.id !== d.id && deptKey(x.name) === deptKey(name));
  if (clash) throw new Error(`มีแผนก "${clash.name}" อยู่แล้ว`);
  await q('UPDATE departments SET name=$2 WHERE id=$1', [id, name]);
  await q('UPDATE exams SET department=$2 WHERE department=$1', [d.name, name]);
  const emps = await q('SELECT id, department FROM employees WHERE department IS NOT NULL');
  const ids = emps.filter((e) => deptKey(e.department) === deptKey(d.name)).map((e) => e.id);
  if (ids.length) await q('UPDATE employees SET department=$2, updated_at=now() WHERE id = ANY($1::int[])', [ids, name]);
  return { id: d.id, name, employees: ids.length };
}

/** Delete a department and its exams. Refused once any of its exams has been given (results are kept). */
export async function deleteDepartment(id) {
  const d = await one('SELECT id, name FROM departments WHERE id=$1', [id]);
  if (!d) throw new Error('ไม่พบแผนก');
  const used = await one('SELECT count(*)::int n FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE x.department=$1', [d.name]);
  if (used.n > 0) throw new Error(`แผนกนี้มีผลสอบแล้ว ${used.n} ชุด จึงลบไม่ได้ เพื่อเก็บประวัติไว้ ปิดใช้งานข้อสอบทีละชุดแทนได้`);
  await q('DELETE FROM exams WHERE department=$1', [d.name]);
  await q('DELETE FROM departments WHERE id=$1', [id]);
  return d;
}

/** Add the next 6-monthly round (after the latest one) for a department. */
export async function addRound(id) {
  const d = await one('SELECT id, name FROM departments WHERE id=$1', [id]);
  if (!d) throw new Error('ไม่พบแผนก');
  const last = await one('SELECT max(milestone_day)::int m FROM exams WHERE department=$1 AND milestone_day >= 360', [d.name]);
  const months = last?.m ? dayToMonths(last.m) + 6 : 12;
  const day = monthsToDay(months);
  const x = await one(
    `INSERT INTO exams (milestone_day, title, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days, count_mode, auto_send, department)
     VALUES ($1, $2, 20, 2, 70, 1, 1, 1, 'calendar', true, $3) RETURNING id`,
    [day, `แบบทดสอบประเมิน รอบ ${stageLabel(day)}`, d.name]
  );
  return { id: x.id, label: stageLabel(day) };
}
