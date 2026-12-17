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

/**
 * Every employee × active exam with its dates and assignment.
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
    q('SELECT * FROM exams WHERE active ORDER BY milestone_day'),
    q('SELECT id, employee_id, exam_id, status, passed FROM assignments'),
  ]);
  const byKey = Object.fromEntries(asg.map((a) => [`${a.employee_id}:${a.exam_id}`, a]));
  const rows = [];
  for (const e of emps) for (const x of exams) rows.push({ e, x, plan: cal.plan(e.sd, x), a: byKey[`${e.id}:${x.id}`] });
  return { cal, today, exams, rows };
}
