import { q } from '@/lib/db';
import EmployeesClient from './EmployeesClient';

export const dynamic = 'force-dynamic';

export default async function EmployeesPage() {
  const [emps, exams, asg] = await Promise.all([
    q(`SELECT id, emp_code, full_name, department, position, phone, email, start_date::text start_date,
              line_user_id IS NOT NULL linked, line_display_name, link_code, active,
              ((now() AT TIME ZONE 'Asia/Bangkok')::date - start_date) days
         FROM employees ORDER BY active DESC, start_date DESC, emp_code`),
    q('SELECT id, milestone_day, title FROM exams ORDER BY milestone_day'),
    q('SELECT id, employee_id, exam_id, status, passed, total_score, max_score FROM assignments'),
  ]);
  const byEmp = {};
  for (const a of asg) {
    (byEmp[a.employee_id] ||= {})[a.exam_id] = {
      id: a.id, status: a.status, passed: a.passed,
      score: a.total_score === null ? null : `${Number(a.total_score)}/${Number(a.max_score)}`,
    };
  }
  return <EmployeesClient employees={emps.map((e) => ({ ...e, asg: byEmp[e.id] || {} }))} exams={exams} />;
}
