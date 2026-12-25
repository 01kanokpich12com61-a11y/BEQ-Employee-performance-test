import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { q } from '@/lib/db';
import { cancelOpenExams } from '@/lib/employees';

// Mark everyone in one department ผู้บริหาร · ไม่ต้องสอบ (e.g. the executives), from the warning on the exam bank page.
export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { department } = await body(req);
  const d = String(department || '').trim();
  if (!d) return bad('ไม่ได้ระบุแผนก');
  const rows = await q("UPDATE employees SET no_exam=true, updated_at=now() WHERE active AND lower(trim(department)) = lower($1) RETURNING id", [d]);
  for (const r of rows) await cancelOpenExams(r.id);
  return ok({ updated: rows.length });
}
