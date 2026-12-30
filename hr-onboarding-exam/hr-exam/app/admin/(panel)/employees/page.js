import { requireFull } from '@/lib/auth';
import { q } from '@/lib/db';
import EmployeesClient from './EmployeesClient';
import { getCalendar, stopStateByDate, examsForEmployee, ACTIVE_EXAMS_SQL } from '@/lib/schedule';
import { bkkToday } from '@/lib/util';
import { isPeriodic } from '@/lib/stage';
import { allExtensions } from '@/lib/probation';
import { addDays } from '@/lib/workcal';

export const dynamic = 'force-dynamic';

export default async function EmployeesPage() {
  await requireFull();
  const [emps, exams, asg, cal] = await Promise.all([
    q(`SELECT id, emp_code, name_title, full_name, department, position, phone, email, start_date::text start_date,
              line_user_id IS NOT NULL linked, line_display_name, link_code, active, no_exam, is_head,
              ((now() AT TIME ZONE 'Asia/Bangkok')::date - start_date) days
         FROM employees ORDER BY active DESC, start_date DESC, emp_code`),
    q(ACTIVE_EXAMS_SQL),
    q('SELECT id, employee_id, exam_id, milestone_day, status, passed, total_score, max_score FROM assignments'),
    getCalendar(),
  ]);
  const ext = await allExtensions();
  const today = bkkToday();
  const byEmp = {};
  for (const a of asg) {
    (byEmp[a.employee_id] ||= {})[`${a.exam_id}:${a.milestone_day}`] = {
      id: a.id, status: a.status, passed: a.passed,
      score: a.total_score === null ? null : `${Number(a.total_score)}/${Number(a.max_score)}`,
    };
  }
  const rows = emps.map((e) => {
    const mine = byEmp[e.id] || {};
    const list = asg.filter((a) => a.employee_id === e.id);
    const xt = ext[e.id] || { shift: 0, total: 0, rounds: [], rows: [] };
    const mineAt = (x) => mine[`${x.id}:${x.milestone_day}`];
    const probation = examsForEmployee(exams, e.department, list, e.is_head).filter((x) => x.milestone_day < 360);
    const stops = e.no_exam ? [] : [
      ...probation.map((x) => {
        const a = mineAt(x);
        const p = cal.plan(!a && xt.shift && x.milestone_day <= 119 ? addDays(e.start_date, xt.shift) : e.start_date, x);
        return { day: x.milestone_day, send: p.send, report: p.report, state: stopStateByDate(a, p, today) };
      }),
      ...xt.rounds.map((d) => {
        const base = probation.find((x) => x.milestone_day === 119);
        if (!base) return null;
        const x = { ...base, milestone_day: d };
        const a = list.find((z) => Number(z.milestone_day) === d);
        const p = cal.plan(e.start_date, x);
        return { day: d, send: p.send, report: p.report, state: stopStateByDate(a && mine[`${a.exam_id}:${d}`], p, today) };
      }).filter(Boolean),
    ];
    const extInfo = xt.total ? { total: xt.total, end: addDays(e.start_date, 118 + xt.total), rows: xt.rows.map((r) => ({ id: r.id, days: r.days, mode: r.mode, stage: r.stage, note: r.note, by: r.created_by, at: r.created_at })) } : null;
    return { ...e, asg: mine, stops, ext: JSON.parse(JSON.stringify(extInfo)) };
  });
  return <EmployeesClient employees={rows} exams={exams.map((x) => ({ id: x.id, milestone_day: x.milestone_day, title: x.title, department: x.department }))}
    departments={(await q('SELECT name FROM departments ORDER BY name')).map((d) => d.name)} />;
}
