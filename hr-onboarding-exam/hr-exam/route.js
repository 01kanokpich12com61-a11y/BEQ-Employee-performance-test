import { ok, bad, body } from '@/lib/http';
import { startExam, submitExam } from '@/lib/exam';

export async function POST(req, { params }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) return bad('ลิงก์ไม่ถูกต้อง', 404);
  const b = await body(req);
  if (b.action === 'start') {
    await startExam(token);
    return ok();
  }
  if (b.action === 'submit') {
    const r = await submitExam(token, b.answers || {});
    return r.ok ? ok(r) : bad(r.error);
  }
  return bad('คำสั่งไม่ถูกต้อง');
}
