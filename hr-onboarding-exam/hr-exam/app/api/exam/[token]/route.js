import { ok, bad, body } from '@/lib/http';
import { startExam, submitExam, loadByToken } from '@/lib/exam';
import { one, q } from '@/lib/db';
import { isEvalStage } from '@/lib/evaluation';
import { saveEmployeeComment } from '@/lib/evalStore';
import { startFlow } from '@/lib/evalFlow';

export async function POST(req, { params }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) return bad('ลิงก์ไม่ถูกต้อง', 404);
  const b = await body(req);
  if (b.action === 'start') {
    const d = await loadByToken(token);
    if (!d) return bad('ไม่พบแบบทดสอบ', 404);
    const now = Date.now();
    if (d.window.opens && now < d.window.opens.getTime() && !d.a.started_at) return bad('ยังไม่ถึงเวลาสอบ');
    if (d.window.closes && now > d.window.closes.getTime() && !d.a.started_at) return bad('หมดเวลาสอบแล้ว');
    await startExam(token);
    return ok();
  }
  // The employee left the exam page (left:1) or came back after ms milliseconds. Only while the exam is open.
  if (b.action === 'away') {
    const left = b.left ? 1 : 0;
    const ms = Math.max(0, Math.min(Number(b.ms) || 0, 6 * 3600 * 1000));
    await q(`UPDATE assignments SET away_count = away_count + $2, away_ms = away_ms + $3
              WHERE token=$1 AND status='in_progress'`, [token, left, Math.round(ms)]);
    return ok();
  }
  if (b.action === 'submit') {
    const r = await submitExam(token, b.answers || {});
    if (r.ok) {
      // probation rounds: the evaluation starts with the employee's own part
      const a = await one('SELECT employee_id, milestone_day FROM assignments WHERE token=$1', [token]);
      if (a && isEvalStage(a.milestone_day)) await startFlow(a.employee_id, a.milestone_day).catch(() => {});
    }
    // Employees are not shown their score: only that the answers were received.
    return r.ok ? ok({ submitted: true }) : bad(r.error);
  }
  if (b.action === 'comment') {
    const a = await one('SELECT employee_id, milestone_day, status FROM assignments WHERE token=$1', [token]);
    if (!a) return bad('ไม่พบแบบทดสอบนี้', 404);
    if (!['submitted', 'graded'].includes(a.status)) return bad('ส่งแบบทดสอบก่อน แล้วจึงเขียนความเห็น');
    if (!isEvalStage(a.milestone_day)) return bad('ด่านนี้ไม่มีแบบประเมิน');
    if (!String(b.text || '').trim()) return bad('พิมพ์ความเห็นก่อนบันทึก');
    await saveEmployeeComment(a.employee_id, a.milestone_day, b.text);
    return ok();
  }
  return bad('คำสั่งไม่ถูกต้อง');
}
