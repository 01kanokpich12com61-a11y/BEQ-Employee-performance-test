import { guard } from '@/lib/auth';
import { ok, bad, body, dbError } from '@/lib/http';
import { cleanEmployee, uniqueLinkCode, cancelOpenExams } from '@/lib/employees';
import { q, one } from '@/lib/db';

export async function PUT(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  try {
    if (b.action === 'unlink') {
      await q('UPDATE employees SET line_user_id=NULL, line_display_name=NULL, link_code=$2, updated_at=now() WHERE id=$1', [id, await uniqueLinkCode()]);
      return ok();
    }
    if (b.action === 'newcode') {
      await q('UPDATE employees SET link_code=$2, updated_at=now() WHERE id=$1', [id, await uniqueLinkCode()]);
      return ok();
    }
    if (b.action === 'toggle') {
      await q('UPDATE employees SET active = NOT active, updated_at=now() WHERE id=$1', [id]);
      return ok();
    }
    const { data, error } = cleanEmployee(b);
    if (error) return bad(error);
    const clash = await one('SELECT id FROM employees WHERE emp_code=$1 AND id<>$2', [data.emp_code, id]);
    if (clash) return bad('รหัสพนักงานนี้มีอยู่แล้ว');
    await q(
      `UPDATE employees SET emp_code=$2, full_name=$3, department=$4, position=$5, phone=$6, email=$7, start_date=$8,
              no_exam=COALESCE($9, no_exam), name_title=CASE WHEN $11 THEN $10 ELSE COALESCE($10, name_title) END,
              is_head=COALESCE($12, is_head), updated_at=now() WHERE id=$1`,
      [id, data.emp_code, data.full_name, data.department, data.position, data.phone, data.email, data.start_date, data.no_exam ?? null, data.name_title, b.name_title !== undefined, data.is_head ?? null]
    );
    if (data.no_exam) await cancelOpenExams(Number(id));
    return ok();
  } catch (e) { return dbError(e); }
}

export async function DELETE(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  await q('DELETE FROM employees WHERE id=$1', [id]);
  return ok();
}
