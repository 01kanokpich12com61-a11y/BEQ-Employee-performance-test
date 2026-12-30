import { notFound, redirect } from 'next/navigation';
import { getAdmin } from '@/lib/auth';
import { canGrade } from '@/lib/graders';
import { q, one } from '@/lib/db';
import GradeClient from './GradeClient';
import { isHRGrader, attemptsOf } from '@/lib/exam';

export const dynamic = 'force-dynamic';

export default async function GradePage({ params }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const me = await getAdmin();
  if (!(await canGrade(me, Number(id)))) redirect('/admin/grading');
  const a = await one(
    `SELECT a.*, e.full_name, e.emp_code, e.department, e.position, x.title, x.pass_percent
       FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id WHERE a.id=$1`,
    [id]
  );
  if (!a) notFound();
  const ans = await q(
    `SELECT an.*, qq.qtype, qq.body, qq.choices, qq.correct_index, qq.guideline, qq.media, qq.extra FROM answers an
       JOIN questions qq ON qq.id=an.question_id WHERE an.assignment_id=$1`,
    [id]
  );
  const order = Object.fromEntries(a.layout.map((l, i) => [l.q, i]));
  ans.sort((x, y) => (order[x.question_id] ?? 999) - (order[y.question_id] ?? 999));
  const plain = (o) => JSON.parse(JSON.stringify(o));
  const past = (await attemptsOf(a.id)).map(({ answers, layout, ...r }) => r);
  return <GradeClient a={plain(a)} answers={plain(ans)} grader={me?.role === 'grader'} hr={isHRGrader(me)} past={plain(past)} />;
}
