import { guard, getAdmin } from '@/lib/auth';
import { ok, bad, body, dbError } from '@/lib/http';
import { q, one } from '@/lib/db';
import { cleanEvaluation } from '@/lib/evaluation';

export async function PUT(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  if (!/^\d+$/.test(id)) return bad('ไม่พบพนักงาน', 404);
  const b = await body(req);
  try {
    if (!(await one('SELECT id FROM employees WHERE id=$1', [id]))) return bad('ไม่พบพนักงาน', 404);
    if (b.nickname !== undefined) {
      await q('UPDATE employees SET nickname=$2, updated_at=now() WHERE id=$1', [id, String(b.nickname).trim().slice(0, 40) || null]);
    }
    if (b.stage === undefined) return ok();
    const { data, error } = cleanEvaluation(b);
    if (error) return bad(error);
    await q(
      `INSERT INTO evaluations (employee_id, stage, absent, personal, sick, other, warnings, ratings, result, comments, updated_at, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now(),$11)
       ON CONFLICT (employee_id, stage) DO UPDATE SET absent=EXCLUDED.absent, personal=EXCLUDED.personal, sick=EXCLUDED.sick,
         other=EXCLUDED.other, warnings=EXCLUDED.warnings, ratings=EXCLUDED.ratings, result=EXCLUDED.result,
         -- keep the employee's own comment if HR's copy of the page was loaded before they wrote it
         comments=EXCLUDED.comments || CASE WHEN COALESCE(EXCLUDED.comments->>'employee','')='' AND COALESCE(evaluations.comments->>'employee','')<>''
           THEN jsonb_build_object('employee', evaluations.comments->>'employee') ELSE '{}'::jsonb END,
         updated_at=now(), updated_by=EXCLUDED.updated_by`,
      [id, data.stage, data.absent, data.personal, data.sick, data.other, data.warnings,
        JSON.stringify(data.ratings), data.result, JSON.stringify(data.comments), (await getAdmin())?.name || null]
    );
    return ok();
  } catch (e) { return dbError(e); }
}
