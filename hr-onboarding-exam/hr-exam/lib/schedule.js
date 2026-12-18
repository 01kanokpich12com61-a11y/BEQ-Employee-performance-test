import { q } from './db';
import { bkkToday } from './util';
import { WorkCalendar, addDays } from './workcal';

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
export const ACTIVE_EXAMS_SQL = `SELECT x.*, EXISTS (SELECT 1 FROM questions qq WHERE qq.exam_id=x.id AND qq.active) AS has_q
  FROM exams x WHERE x.active ORDER BY x.milestone_day, x.department NULLS FIRST`;

/** Department names are matched loosely: case, spaces and the word แผนก/ฝ่าย are ignored. */
export function deptKey(d) {
  return String(d || '').trim().toLowerCase().replace(/^(แผนก|ฝ่าย)\s*/, '').replace(/\s+/g, '');
}

/**
 * The exams one employee takes: for every milestone, their department's set if it has an active
 * exam for it that has questions, otherwise the shared set (department NULL). `exams` = ACTIVE_EXAMS_SQL rows.
 */
export function pickExams(exams, department) {
  const k = deptKey(department);
  const by = new Map();
  for (const x of exams) {
    if (x.department) continue;
    by.set(x.milestone_day, x);
  }
  if (k) for (const x of exams) if (x.department && x.has_q !== false && deptKey(x.department) === k) by.set(x.milestone_day, x);
  return [...by.values()].sort((a, b) => a.milestone_day - b.milestone_day);
}

/**
 * One employee's exams in milestone order. asg: their assignments [{ exam_id, milestone_day }]; an exam
 * already given for a milestone stays the one that counts.
 */
export function examsForEmployee(exams, department, asg = []) {
  const byId = Object.fromEntries(exams.map((x) => [x.id, x]));
  return pickExams(exams, department).map((p) => {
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
      `SELECT id, emp_code, full_name, department, position, line_user_id, active, start_date::text AS sd
         FROM employees
        WHERE start_date >= $1::date - 400 ${activeOnly ? 'AND active' : ''}
          ${employeeIds ? 'AND id = ANY($2::int[])' : ''}
        ORDER BY start_date, full_name`,
      employeeIds ? [today, employeeIds] : [today]
    ),
    q(ACTIVE_EXAMS_SQL),
    q('SELECT id, employee_id, exam_id, milestone_day, status, passed FROM assignments'),
  ]);
  const byKey = Object.fromEntries(asg.map((a) => [`${a.employee_id}:${a.exam_id}`, a]));
  // An exam already given for a milestone stays the one that counts, even if the department set changes later.
  const byMilestone = Object.fromEntries(asg.map((a) => [`${a.employee_id}:${a.milestone_day}`, a]));
  const examById = Object.fromEntries(exams.map((x) => [x.id, x]));
  const rows = [];
  for (const e of emps) {
    for (const picked of pickExams(exams, e.department)) {
      const a = byKey[`${e.id}:${picked.id}`] || byMilestone[`${e.id}:${picked.milestone_day}`];
      const x = (a && examById[a.exam_id]) || picked;
      rows.push({ e, x, plan: cal.plan(e.sd, x), a });
    }
  }
  return { cal, today, exams, rows };
}
