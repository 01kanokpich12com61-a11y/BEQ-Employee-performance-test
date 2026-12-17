import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { createAssignment, sendAssignment } from '@/lib/exam';

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { employee_id, exam_id, send } = await body(req);
  if (!employee_id || !exam_id) return bad('กรุณาเลือกพนักงานและแบบทดสอบ');
  try {
    const { assignment, created } = await createAssignment(Number(employee_id), Number(exam_id));
    if (!created) return bad('พนักงานคนนี้มีแบบทดสอบชุดนี้อยู่แล้ว');
    let sendResult = null;
    if (send) sendResult = await sendAssignment(assignment.id);
    return ok({ id: assignment.id, token: assignment.token, sendResult });
  } catch (e) { return bad(e.message); }
}
