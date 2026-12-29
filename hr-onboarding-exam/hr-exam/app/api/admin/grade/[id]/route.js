import { getAdmin } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { gradeAssignment, confirmGrading, returnGrading, isHRGrader } from '@/lib/exam';
import { canGrade } from '@/lib/graders';
import { NextResponse } from 'next/server';

export async function POST(req, { params }) {
  const me = await getAdmin();
  if (!me) return NextResponse.json({ error: 'กรุณาเข้าสู่ระบบ' }, { status: 401 });
  const { id } = await params;
  if (!/^\d+$/.test(id)) return bad('ไม่พบรายการ', 404);
  if (!(await canGrade(me, Number(id)))) return NextResponse.json({ error: 'ข้อสอบนี้ไม่ได้มอบหมายให้คุณตรวจ' }, { status: 403 });
  const { scores, note, action } = await body(req);
  const hr = isHRGrader(me);
  if (action === 'confirm' || action === 'return') {
    if (!hr) return NextResponse.json({ error: 'เฉพาะ HR ยืนยันหรือส่งกลับคะแนนได้' }, { status: 403 });
    const r = action === 'confirm' ? await confirmGrading(Number(id), me.name || 'HR') : await returnGrading(Number(id), note);
    return r.ok ? ok(r) : bad(r.error);
  }
  // Recorded under the logged-in person's name, so it is clear who graded.
  // HR's own grading is final; anyone else's waits for HR to confirm.
  const r = await gradeAssignment(Number(id), scores, note, me.name || 'HR', { byHR: hr });
  return r.ok ? ok(r) : bad(r.error);
}
