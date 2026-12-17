import { guard, randomToken } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { sendAssignment } from '@/lib/exam';
import { q, one } from '@/lib/db';

export async function POST(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const { action } = await body(req);
  const a = await one('SELECT * FROM assignments WHERE id=$1', [id]);
  if (!a) return bad('ไม่พบรายการ', 404);

  if (action === 'send' || action === 'remind') {
    const r = await sendAssignment(a.id, { reminder: action === 'remind' });
    return r.ok ? ok() : bad(r.error);
  }
  if (action === 'cancel') {
    if (['submitted', 'graded'].includes(a.status)) return bad('ส่งคำตอบแล้ว ยกเลิกไม่ได้');
    await q("UPDATE assignments SET status='expired' WHERE id=$1", [a.id]);
    return ok();
  }
  if (action === 'reopen') {
    // Let the employee take the same question set again (e.g. technical problem). Clears answers.
    await q('DELETE FROM answers WHERE assignment_id=$1', [a.id]);
    await q(
      `UPDATE assignments SET status = CASE WHEN sent_at IS NULL THEN 'pending' ELSE 'sent' END,
         started_at=NULL, submitted_at=NULL, graded_at=NULL, graded_by=NULL, mc_score=NULL, mc_max=NULL,
         essay_score=NULL, essay_max=NULL, total_score=NULL, max_score=NULL, passed=NULL, grader_note=NULL,
         reminder_sent_at=NULL, token=$2, due_date=GREATEST(due_date, (now() AT TIME ZONE 'Asia/Bangkok')::date + 3)
       WHERE id=$1`,
      [a.id, randomToken()]
    );
    return ok();
  }
  return bad('คำสั่งไม่ถูกต้อง');
}

export async function DELETE(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  await q('DELETE FROM assignments WHERE id=$1', [id]);
  return ok();
}
