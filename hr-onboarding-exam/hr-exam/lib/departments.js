import { q, one, sql, seedDepartmentExams } from './db';
import { deptKey } from './schedule';
import { monthsToDay, dayToMonths, stageLabel, quarterDay, PROBATION } from './stage';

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
  await seedDepartmentExams(sql(), name, { audience: true });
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

const aud = (a) => (a === 'head' ? 'head' : 'staff');
const WHO = { staff: 'แบบทดสอบประเมิน', head: 'แบบทดสอบหัวหน้าชั้นต้น' };

/** Add the next 6-monthly round (after the latest one) for a department's staff or its first-line heads. */
export async function addRound(id, audience) {
  const a = aud(audience);
  const d = await one('SELECT id, name FROM departments WHERE id=$1', [id]);
  if (!d) throw new Error('ไม่พบแผนก');
  const last = await one('SELECT max(milestone_day)::int m FROM exams WHERE department=$1 AND milestone_day >= 360 AND milestone_day < 100000 AND audience=$2', [d.name, a]);
  const months = last?.m ? dayToMonths(last.m) + 6 : 12;
  const day = monthsToDay(months);
  const x = await one(
    `INSERT INTO exams (milestone_day, title, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days, count_mode, auto_send, department, audience)
     VALUES ($1, $2, 20, 2, 70, 1, 1, 1, 'calendar', true, $3, $4) RETURNING id`,
    [day, `${WHO[a]} รอบ ${stageLabel(day)}`, d.name, a]
  );
  return { id: x.id, label: stageLabel(day) };
}

/** 'half' = every 6 months from 1 year (per person); 'quarter' = calendar quarters on dates HR sets. */
export async function setCycle(id, cycle, audience) {
  if (!['half', 'quarter'].includes(cycle)) throw new Error('รูปแบบรอบไม่ถูกต้อง');
  if (aud(audience) === 'head') {
    // first-line heads have their own cycle; only their rounds are switched
    const d = await one('UPDATE departments SET head_cycle=$2 WHERE id=$1 RETURNING id, name, head_cycle', [id, cycle]);
    if (!d) throw new Error('ไม่พบแผนก');
    if (cycle === 'quarter') await q("UPDATE exams SET active=false WHERE department=$1 AND audience='head' AND milestone_day >= 360 AND milestone_day < 100000", [d.name]);
    else {
      await q("UPDATE exams SET active=false WHERE department=$1 AND audience='head' AND milestone_day >= 100000", [d.name]);
      await q("UPDATE exams SET active=true WHERE department=$1 AND audience='head' AND milestone_day >= 360 AND milestone_day < 100000", [d.name]);
    }
    return d;
  }
  const d = await one('UPDATE departments SET cycle=$2 WHERE id=$1 RETURNING id, name, cycle', [id, cycle]);
  if (!d) throw new Error('ไม่พบแผนก');
  // Switch the other cycle's rounds off (kept, not deleted, so past results stay).
  if (cycle === 'quarter') await q("UPDATE exams SET active=false WHERE department=$1 AND audience='staff' AND milestone_day >= 360 AND milestone_day < 100000", [d.name]);
  else await q("UPDATE exams SET active=false WHERE department=$1 AND audience='staff' AND milestone_day >= 100000", [d.name]);
  if (cycle === 'half') {
    await q("UPDATE exams SET active=true WHERE department=$1 AND audience='staff' AND milestone_day >= 360 AND milestone_day < 100000", [d.name]);
    await seedDepartmentExams(sql(), d.name, { audience: true });
  }
  return d;
}

/** Add one calendar quarter: the exam date HR picked, a format name (ทฤษฎี, Present …) and how it is assessed. */
export async function addQuarter(id, { year, quarter, date, format, mode, audience }) {
  const a = aud(audience);
  const d = await one('SELECT id, name FROM departments WHERE id=$1', [id]);
  if (!d) throw new Error('ไม่พบแผนก');
  const y = Number(year), qn = Number(quarter);
  if (!(y >= 2020 && y <= 2100) || ![1, 2, 3, 4].includes(qn)) throw new Error('ปีหรือไตรมาสไม่ถูกต้อง');
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('วันสอบไม่ถูกต้อง');
  const day = quarterDay(y, qn);
  const dup = await one('SELECT 1 FROM exams WHERE department=$1 AND milestone_day=$2 AND audience=$3', [d.name, day, a]);
  if (dup) throw new Error(`มีไตรมาส ${qn}/${y + 543}${a === 'head' ? ' ของหัวหน้าชั้นต้น' : ''} อยู่แล้ว`);
  const fmt = String(format || '').trim().slice(0, 60) || null;
  const x = await one(
    `INSERT INTO exams (milestone_day, title, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days,
                        count_mode, auto_send, department, mode, exam_date, format, audience)
     VALUES ($1, $2, 20, 2, 70, 1, 1, 1, 'calendar', true, $3, $4, $5::date, $6, $7) RETURNING id`,
    [day, `${a === 'head' ? 'แบบทดสอบหัวหน้าชั้นต้น ' : 'แบบทดสอบ'}ไตรมาส ${qn}/${y + 543}${fmt ? `: ${fmt}` : ''}`, d.name, mode === 'hr' ? 'hr' : 'online', date || null, fmt, a]
  );
  return { id: x.id };
}

/** Add a probation stage (day 1 – 359): a standard one that is missing, or any day HR wants (e.g. 45 วัน). */
export async function addStage(id, dayRaw) {
  const d = await one('SELECT id, name FROM departments WHERE id=$1', [id]);
  if (!d) throw new Error('ไม่พบแผนก');
  const day = Number(dayRaw);
  if (!Number.isInteger(day) || day < 1 || day > 359) throw new Error('ใส่จำนวนวัน 1 – 359 (ตั้งแต่ 1 ปีขึ้นไปใช้รอบพนักงานประจำ)');
  const dup = await one("SELECT 1 FROM exams WHERE department=$1 AND milestone_day=$2 AND audience='staff'", [d.name, day]);
  if (dup) throw new Error(`มีด่าน ${day === 1 ? 'วันแรก' : `${day} วัน`} อยู่แล้ว`);
  const std = PROBATION.find((s) => s.d === day);
  const x = await one(
    `INSERT INTO exams (milestone_day, title, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days, count_mode, auto_send, department)
     VALUES ($1, $2, $3, $4, 70, 1, $5, $5, $8, $6, $7) RETURNING id`,
    [day, std?.title || `แบบทดสอบ ${day} วัน`, std?.mc || 10, std?.es ?? 1, std?.send ?? (day === 1 ? 0 : 1), day !== 1, d.name, std?.mode || 'calendar']
  );
  return { id: x.id };
}
