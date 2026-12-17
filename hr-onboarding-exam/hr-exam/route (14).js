import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { cleanEmployee, upsertEmployee } from '@/lib/employees';

export const maxDuration = 60;

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { rows } = await body(req);
  if (!Array.isArray(rows) || !rows.length) return bad('ไม่พบข้อมูลในไฟล์');
  if (rows.length > 2000) return bad('นำเข้าได้ครั้งละไม่เกิน 2,000 แถว');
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
