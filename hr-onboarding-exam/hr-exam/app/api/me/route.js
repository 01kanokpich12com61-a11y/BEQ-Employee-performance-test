import { ok, bad, body } from '@/lib/http';
import { q, one } from '@/lib/db';
import { thDate } from '@/lib/util';
import { stopState } from '@/components/Journey';

// Employee self-service: look up your own exams with employee code + personal 6-digit code.
export async function POST(req) {
  const b = await body(req);
  const code = String(b.emp_code || '').trim();
  const pin = String(b.code || '').replace(/\D/g, '');
  if (!code || pin.length !== 6) return bad('กรอกรหัสพนักงานและรหัสส่วนตัว 6 หลักให้ครบ');
  const e = await one(
    `SELECT id, full_name, emp_code, ((now() AT TIME ZONE 'Asia/Bangkok')::date - start_date) days
       FROM employees WHERE lower(emp_code)=lower($1) AND link_code=$2 AND active`,
    [code, pin]
  );
  if (!e) {
    await new Promise((r) => setTimeout(r, 700));
    return bad('รหัสพนักงานหรือรหัสส่วนตัวไม่ตรงกัน ตรวจสอบอีกครั้ง หรือสอบถามฝ่าย HR', 401);
  }
  const [exams, asg] = await Promise.all([
    q('SELECT id, milestone_day, title, send_before_days FROM exams WHERE active ORDER BY milestone_day'),
    q(`SELECT a.exam_id, a.status, a.passed, a.token, a.due_date::text due, a.total_score, a.max_score, x.title, x.milestone_day
         FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE a.employee_id=$1 ORDER BY x.milestone_day`, [e.id]),
  ]);
  const today = Number(e.days);
  const byExam = Object.fromEntries(asg.map((a) => [a.exam_id, a]));
  const openOnes = asg.filter((a) => ['pending', 'sent', 'in_progress'].includes(a.status));
  const stops = exams.map((x) => ({
    day: x.milestone_day,
    state: openOnes[0] && openOnes[0].exam_id === x.id ? 'current' : stopState(byExam[x.id], x.milestone_day, today),
  }));
  const next = exams.find((x) => !byExam[x.id] && x.milestone_day > today);
  return ok({
    name: e.full_name,
    today,
    stops,
    open: openOnes.map((a) => ({ token: a.token, title: a.title, milestone: a.milestone_day, due: thDate(a.due), started: a.status === 'in_progress', overdue: a.due < new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) })),
    done: asg.filter((a) => ['submitted', 'graded'].includes(a.status)).map((a) => ({ title: a.title, milestone: a.milestone_day, status: a.status, passed: a.passed })),
    next: next ? { milestone: next.milestone_day, inDays: next.milestone_day - today, sendIn: Math.max(0, next.milestone_day - next.send_before_days - today) } : null,
  });
}
