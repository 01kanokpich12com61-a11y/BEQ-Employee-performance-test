import { requireFull } from '@/lib/auth';
import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import { EVAL_STAGES } from '@/lib/evaluation';
import { allExtensions } from '@/lib/probation';
import EvalClient from './EvalClient';

export const dynamic = 'force-dynamic';

export default async function EvalPage({ params, searchParams }) {
  await requireFull();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const emp = await one(
    `SELECT id, emp_code, name_title, full_name, nickname, department, position, start_date::text start_date,
            ((now() AT TIME ZONE 'Asia/Bangkok')::date - start_date) + 1 AS day_no
       FROM employees WHERE id=$1`, [id]);
  if (!emp) notFound();
  const xt = (await allExtensions([emp.id]))[emp.id];
  const stages = [...EVAL_STAGES, ...(xt?.rounds || [])];
  const [evals, asg] = await Promise.all([
    q(`SELECT stage, absent, personal, sick, other, warnings, ratings, result, comments, updated_at, flow FROM evaluations WHERE employee_id=$1`, [id]),
    q(`SELECT id, milestone_day, status, total_score, max_score, passed FROM assignments
        WHERE employee_id=$1 AND milestone_day = ANY($2::int[]) ORDER BY id`, [id, stages]),
  ]);
  const plain = (o) => JSON.parse(JSON.stringify(o));
  const byStage = Object.fromEntries(evals.map((e) => [e.stage, plain(e)]));
  const exams = Object.fromEntries(asg.map((a) => [a.milestone_day, plain(a)]));
  const first = Number(sp?.stage) || stages.filter((s) => s <= emp.day_no).pop() || 7;
  return <EvalClient emp={plain(emp)} evals={byStage} exams={exams} stages={stages} initialStage={stages.includes(first) ? first : 7} />;
}
