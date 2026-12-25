import { requireFull } from '@/lib/auth';
import { q } from '@/lib/db';
import EmployeesClient from './EmployeesClient';
import { getCalendar, stopStateByDate, examsForEmployee, ACTIVE_EXAMS_SQL } from '@/lib/schedule';
import { bkkToday } from '@/lib/util';
import { isPeriodic } from '@/lib/stage';

export const dynamic = 'force-dynamic';

export default async function EmployeesPage() {
  await requireFull();
  const [emps, exams, asg, cal] = await Promise.all([
    q(`SELECT id, emp_code, name_title, full_name, department, position, phone, email, start_date::text start_date,
              line_user_id IS NOT NULL linked, line_display_name, link_code, active, no_exam,
              ((now() AT TIME ZONE 'Asia/Bangkok')::date - start_date) days
         FROM employees ORDER BY active DESC, start_date DESC, emp_code`),
    q(ACTIVE_EXAMS_SQL),
    q('SELECT id, employee_id, exam_id, milestone_day, status, passed, total_score, max_score FROM assignments'),
    getCalendar(),
  ]);
  const today = bkkToday();
  const byEmp = {};
  for (const a of asg) {
    (byEmp[a.employee_id] ||= {})[a.exam_id] = {
      id: a.id, status: a.status, passed: a.passed,
      score: a.total_score === null ? null : `${Number(a.total_score)}/${Number(a.max_score)}`,
    };
  }
  const rows = emps.map((e) => {
    const mine = byEmp[e.id] || {};
    const list = asg.filter((a) => a.employee_id === e.id);
    const stops = e.no_exam ? [] : examsForEmployee(exams, e.department, list).filter((x) => x.milestone_day < 360).map((x) => {
      const p = cal.plan(e.start_date, x);
      return { day: x.milestone_day, send: p.send, report: p.report, state: stopStateByDate(mine[x.id], p, today) };
    });
    return { ...e, asg: mine, stops };
  });
  return <EmployeesClient employees={rows} exams={exams.map((x) => ({ id: x.id, milestone_day: x.milestone_day, title: x.title, department: x.department }))}
    departments={(await q('SELECT name FROM departments ORDER BY name')).map((d) => d.name)} />;
}
