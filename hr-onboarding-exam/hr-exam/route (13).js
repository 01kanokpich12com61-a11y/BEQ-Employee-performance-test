import { guard } from '@/lib/auth';
import { ok, bad, body, dbError } from '@/lib/http';
import { cleanEmployee, upsertEmployee } from '@/lib/employees';
import { one } from '@/lib/db';

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  const { data, error } = cleanEmployee(b);
  if (error) return bad(error);
  if (await one('SELECT 1 FROM employees WHERE emp_code=$1', [data.emp_code])) return bad('รหัสพนักงานนี้มีอยู่แล้ว');
  try {
    const r = await upsertEmployee(data);
    return ok({ id: r.id });
  } catch (e) { return dbError(e); }
}
