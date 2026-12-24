import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { cleanEmployee, upsertEmployee } from '@/lib/employees';
import { q } from '@/lib/db';

export const maxDuration = 60;

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { rows, dryRun } = await body(req);
  if (!Array.isArray(rows) || !rows.length) return bad('ไม่พบข้อมูลในไฟล์');
  if (rows.length > 2000) return bad('นำเข้าได้ครั้งละไม่เกิน 2,000 แถว');
  if (dryRun) {
    // check only, nothing saved: each row's problem, or whether it adds someone new or updates them
    const seen = new Map(), codes = [];
    const checks = rows.map((r, i) => {
      const { data, error } = cleanEmployee(r || {});
      if (error) return { error };
      if (seen.has(data.emp_code)) return { error: `รหัสซ้ำกับแถว ${seen.get(data.emp_code) + 2}` };
      seen.set(data.emp_code, i); codes.push(data.emp_code);
      return { code: data.emp_code };
    });
    const have = new Set((await q('SELECT emp_code FROM employees WHERE emp_code = ANY($1)', [codes])).map((x) => x.emp_code));
    return ok({ checks: checks.map((c) => (c.error ? c : { status: have.has(c.code) ? 'update' : 'new' })) });
  }
  let created = 0, updated = 0;
  const errors = [];
  for (let i = 0; i < rows.length; i++) {
    const { data, error } = cleanEmployee(rows[i] || {});
    if (error) { errors.push(`แถว ${i + 2}: ${error}`); continue; }
    try {
      const r = await upsertEmployee(data);
      r.created ? created++ : updated++;
    } catch (e) { errors.push(`แถว ${i + 2}: ${e.message}`); }
  }
  return ok({ created, updated, errors });
}
