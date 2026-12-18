import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { q, one } from '@/lib/db';
import { deptKey } from '@/lib/schedule';

/** Add a department: copy the shared set's settings (not its questions) for every milestone except day 1. */
export async function POST(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  if (b.action !== 'add_department') return bad('ไม่รู้จักคำสั่งนี้');
  const name = String(b.department || '').trim().replace(/\s+/g, ' ');
  if (!name) return bad('กรอกชื่อแผนก');
  if (name.length > 80) return bad('ชื่อแผนกยาวเกินไป');
  const existing = await q('SELECT DISTINCT department FROM exams WHERE department IS NOT NULL');
  const same = existing.find((r) => deptKey(r.department) === deptKey(name));
  if (same) return bad(`มีชุดข้อสอบของแผนก "${same.department}" อยู่แล้ว`);
  const rows = await q(
    `INSERT INTO exams (milestone_day, title, description, mc_count, essay_count, pass_percent, time_limit_min, due_days,
                        active, send_before_days, due_before_days, count_mode, auto_send, department)
     SELECT milestone_day, regexp_replace(title, '^(แบบทดสอบ[^:]*)', '\\1 (' || $1 || ')'), description, mc_count, essay_count,
            pass_percent, time_limit_min, due_days, true, send_before_days, due_before_days, count_mode, auto_send, $1
       FROM exams WHERE department IS NULL AND milestone_day <> 1
     RETURNING id`,
    [name]
  );
  return ok({ created: rows.length, department: name });
}

/** Remove a department's sets. Only when none of them has been given to anyone; otherwise switch them off instead. */
export async function DELETE(req) {
  const g = await guard(); if (g) return g;
  const name = new URL(req.url).searchParams.get('department');
  if (!name) return bad('ไม่ระบุแผนก');
  const used = await one(
    'SELECT count(*)::int n FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE x.department=$1', [name]
  );
  if (used.n > 0) {
    await q('UPDATE exams SET active=false WHERE department=$1', [name]);
    return ok({ removed: false, disabled: true, given: used.n });
  }
  const r = await q('DELETE FROM exams WHERE department=$1 RETURNING id', [name]);
  return ok({ removed: true, count: r.length });
}
