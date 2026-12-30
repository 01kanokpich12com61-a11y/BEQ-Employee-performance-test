import { allExtensions } from './probation';
import { FINAL } from './evaluation';
import { monthsToDay, dayToMonths, stageLabel, isPeriodic } from './stage';
import { q } from './db';
import { bkkToday } from './util';
import { WorkCalendar, addDays, daysBetween } from './workcal';

export { WorkCalendar, addDays, daysBetween } from './workcal';

/** Load the calendar with every holiday from the database. */
export async function getCalendar() {
  const rows = await q('SELECT d::text AS d FROM holidays');
  return new WorkCalendar(rows.map((r) => r.d));
}

/**
 * Milestone state for the employee journey, by date.
 * a: their assignment for that exam (or undefined); plan: cal.plan(...)
 */
export function stopStateByDate(a, plan, today = bkkToday()) {
  if (!a) return today > addDays(plan.report, 7) ? 'missed' : 'ahead';
  if (a.status === 'graded') return a.passed ? 'passed' : 'failed';
  if (a.status === 'submitted') return 'waiting';
  if (a.status === 'expired') return 'missed';
  return 'open';
}

export const MODE_UNIT = { work: 'วันทำงาน', calendar: 'วัน' };

/** Active exams of every department, flagged with whether their bank has any active question. */
export const ACTIVE_EXAMS_SQL = `SELECT x.*, to_char(x.exam_date, 'YYYY-MM-DD') AS exam_on, EXISTS (SELECT 1 FROM questions qq WHERE qq.exam_id=x.id AND qq.active) AS has_q
  FROM exams x WHERE x.active ORDER BY x.milestone_day, x.department NULLS FIRST`;

/** Department names are matched loosely: case, spaces and the word แผนก/ฝ่าย are ignored. */
export function deptKey(d) {
  return String(d || '').trim().toLowerCase().replace(/^(แผนก|ฝ่าย)\s*/, '').replace(/\s+/g, '');
}

/**
 * The exams one employee takes: the active exams of their department (matched by name), in stage order.
 * There is no shared set: an employee whose department has no exams gets none (the dashboard warns HR).
 */
export function pickExams(exams, department, isHead = false) {
  const k = deptKey(department);
  if (!k) return [];
  // probation stages are for everyone; after probation a first-line head takes the head rounds instead of the staff rounds
  const want = isHead ? 'head' : 'staff';
  return exams
    .filter((x) => x.department && deptKey(x.department) === k)
    .filter((x) => (Number(x.milestone_day) < 360 ? (x.audience || 'staff') === 'staff' : (x.audience || 'staff') === want))
    .sort((a, b) => a.milestone_day - b.milestone_day);
}

/**
 * One employee's exams in milestone order. asg: their assignments [{ exam_id, milestone_day }]; an exam
 * already given for a milestone stays the one that counts.
 */
export function examsForEmployee(exams, department, asg = [], isHead = false) {
  const byId = Object.fromEntries(exams.map((x) => [x.id, x]));
  return pickExams(exams, department, isHead).map((p) => {
    const a = asg.find((z) => z.exam_id === p.id) || asg.find((z) => Number(z.milestone_day) === p.milestone_day);
    return (a && byId[a.exam_id]) || p;
  });
}

/**
 * Every employee × the active exams of their department (or the shared set), with dates and assignment.
 * Returns { cal, today, exams, rows: [{ e, x, plan, a }] }.
 */
export async function loadPlans({ activeOnly = true, employeeIds = null } = {}) {
  const today = bkkToday();
  const [cal, emps, exams, asg] = await Promise.all([
    getCalendar(),
    q(
      `SELECT id, emp_code, full_name, department, position, line_user_id, active, no_exam, is_head, start_date::text AS sd
         FROM employees
        WHERE start_date <= $1::date + 60 ${activeOnly ? 'AND active' : ''}
          ${employeeIds ? 'AND id = ANY($2::int[])' : ''}
        ORDER BY start_date, full_name`,
      employeeIds ? [today, employeeIds] : [today]
    ),
    q(ACTIVE_EXAMS_SQL),
    q('SELECT id, employee_id, exam_id, milestone_day, status, passed FROM assignments'),
  ]);
  const byKey = Object.fromEntries(asg.map((a) => [`${a.employee_id}:${a.exam_id}:${a.milestone_day}`, a]));
  // An exam already given for a milestone stays the one that counts, even if the department set changes later.
  const byMilestone = Object.fromEntries(asg.map((a) => [`${a.employee_id}:${a.milestone_day}`, a]));
  const examById = Object.fromEntries(exams.map((x) => [x.id, x]));
  const ext = await allExtensions(emps.map((e) => e.id));
  const rows = [];
  for (const e of emps) {
    const xt = ext[e.id] || { shift: 0, total: 0, rounds: [] };
    const mine = pickExams(exams, e.department, e.is_head);
    for (const picked of mine) {
      const a = byKey[`${e.id}:${picked.id}:${picked.milestone_day}`] || byMilestone[`${e.id}:${picked.milestone_day}`];
      if (e.no_exam && (!a || a.status === 'expired')) continue; // ผู้บริหาร / ไม่ต้องสอบ: nothing is sent or chased
      const x = (a && examById[a.exam_id]) || picked;
      // probation extended before this round went out: it moves later by the days extended
      const start = !a && xt.shift && x.milestone_day <= FINAL ? addDays(e.sd, xt.shift) : e.sd;
      const plan = cal.plan(start, x);
      if (!plan) continue; // quarterly round without an exam date yet
      // Quarterly rounds are for staff who have finished probation (119 days, plus any extension) by the exam date.
      if (x.milestone_day >= 100000 && !a && (e.sd > plan.report || daysBetween(e.sd, plan.report) + 1 < 120 + xt.total)) continue;
      rows.push({ e, x, plan, a });
    }
    // Every 6 months after the last round the department has a set for, the latest set is used again,
    // so long-serving staff get their next round on their own 6-month date. Only the round now due (or
    // already given) is listed: rounds that passed before the employee was in the system are not chased.
    const lastSet = mine.filter((m) => isPeriodic(m.milestone_day)).sort((a, b) => b.milestone_day - a.milestone_day)[0];
    if (lastSet && !e.no_exam) {
      const tenure = dayToMonths(daysBetween(e.sd, today) + 1);
      for (let mo = dayToMonths(lastSet.milestone_day) + 6; mo <= tenure + 6; mo += 6) {
        const day = monthsToDay(mo);
        const a = byMilestone[`${e.id}:${day}`];
        const x = { ...((a && examById[a.exam_id]) || lastSet), milestone_day: day, repeat: true, title: `แบบทดสอบประเมิน รอบ ${stageLabel(day)}` };
        const plan = cal.plan(e.sd, x);
        if (!plan || (!a && plan.report < addDays(today, -7))) continue;
        rows.push({ e, x, plan, a });
      }
    }
    // extra final rounds after an extension: the 119-day exam again, at the new end of probation
    const final = mine.find((m) => m.milestone_day === FINAL);
    for (const stage of xt.rounds) {
      const a = byMilestone[`${e.id}:${stage}`];
      const base = (a && examById[a.exam_id]) || final;
      if (!base || (e.no_exam && (!a || a.status === 'expired'))) continue;
      const x = { ...base, milestone_day: stage, ext: true, auto_send: true };
      const plan = cal.plan(e.sd, x);
      if (plan) rows.push({ e, x, plan, a });
    }
  }
  return { cal, today, exams, rows };
}

/** What an employee may see of a stage: handed in or not, never the score or pass/fail. */
export const forEmployee = (state) => (['passed', 'failed', 'waiting'].includes(state) ? 'sent' : state);
