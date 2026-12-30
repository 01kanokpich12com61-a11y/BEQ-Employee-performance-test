import { ok, bad, body } from '@/lib/http';
import { q, one } from '@/lib/db';
import { thDate } from '@/lib/util';
import { getCalendar, stopStateByDate, daysBetween, examsForEmployee, ACTIVE_EXAMS_SQL, forEmployee } from '@/lib/schedule';
import { bkkToday } from '@/lib/util';
import { stageLabel, isPeriodic } from '@/lib/stage';
const unitLabel = (x) => (x.milestone_day >= 360 ? stageLabel(x.milestone_day) : `${x.milestone_day} ${x.count_mode === 'work' ? 'วันทำงาน' : 'วัน'}`);

// Employee self-service: look up your own exams with employee code + personal 6-digit code.
export async function POST(req) {
  const b = await body(req);
  const code = String(b.emp_code || '').trim();
  const pin = String(b.code || '').replace(/\D/g, '');
  if (!code || pin.length !== 6) return bad('กรอกรหัสพนักงานและรหัสส่วนตัว 6 หลักให้ครบ');
  const e = await one(
    `SELECT id, full_name, emp_code, department, is_head, start_date::text AS sd
       FROM employees WHERE lower(emp_code)=lower($1) AND link_code=$2 AND active`,
    [code, pin]
  );
  if (!e) {
    await new Promise((r) => setTimeout(r, 700));
    return bad('รหัสพนักงานหรือรหัสส่วนตัวไม่ตรงกัน ตรวจสอบอีกครั้ง หรือสอบถามฝ่าย HR', 401);
  }
  const [cal, allExams, asg] = await Promise.all([
    getCalendar(),
    q(ACTIVE_EXAMS_SQL),
    q(`SELECT a.exam_id, a.status, a.passed, a.token, a.due_date::text due, a.total_score, a.max_score, x.title, x.milestone_day
         FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE a.employee_id=$1 ORDER BY x.milestone_day`, [e.id]),
  ]);
  const exams = examsForEmployee(allExams, e.department, asg, e.is_head);
  const todayIso = bkkToday();
  const diff = daysBetween(e.sd, todayIso);
  const today = diff < 0 ? diff : diff + 1; // first day at work = day 1; negative = days before starting
  const byExam = Object.fromEntries(asg.map((a) => [`${a.exam_id}:${a.milestone_day}`, a]));
  const at = (x) => byExam[`${x.id}:${x.milestone_day}`];
  const openOnes = asg.filter((a) => ['pending', 'sent', 'in_progress'].includes(a.status));
  const plans = Object.fromEntries(exams.map((x) => [x.id, cal.plan(e.sd, x)]));
  const stops = exams.filter((x) => x.milestone_day < 360).map((x) => ({
    day: x.milestone_day,
    unit: x.count_mode === 'work' ? 'วันทำงาน' : 'วัน',
    state: openOnes[0] && openOnes[0].exam_id === x.id && Number(openOnes[0].milestone_day) === x.milestone_day ? 'current' : forEmployee(stopStateByDate(at(x), plans[x.id], todayIso)),
  }));
  const next = exams.find((x) => x.auto_send !== false && x.mode !== 'hr' && !at(x) && plans[x.id] && plans[x.id].report >= todayIso && (x.milestone_day < 100000 || daysBetween(e.sd, plans[x.id].report) >= 119));
  return ok({
    name: e.full_name,
    today,
    stops,
    open: openOnes.map((a) => ({ token: a.token, title: a.title, milestone: a.milestone_day, due: thDate(a.due), started: a.status === 'in_progress', overdue: a.due < new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) })),
    done: asg.filter((a) => ['submitted', 'graded'].includes(a.status)).map((a) => ({ title: a.title, milestone: a.milestone_day })),
    next: next ? { milestone: next.milestone_day, label: unitLabel(next), periodic: next.milestone_day >= 360, unit: next.count_mode === 'work' ? 'วันทำงาน' : 'วัน', sendOn: thDate(plans[next.id].send), sendIn: Math.max(0, daysBetween(todayIso, plans[next.id].send)) } : null,
  });
}
