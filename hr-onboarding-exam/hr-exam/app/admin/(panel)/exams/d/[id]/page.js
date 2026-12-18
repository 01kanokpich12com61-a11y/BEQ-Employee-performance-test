import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import { deptKey } from '@/lib/schedule';
import DeptClient from './DeptClient';

export const dynamic = 'force-dynamic';

export default async function DeptPage({ params }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const d = await one('SELECT id, name, cycle FROM departments WHERE id=$1', [id]);
  if (!d) notFound();
  const [exams, emps] = await Promise.all([
    q(`SELECT x.id, x.title, x.milestone_day, x.active, x.auto_send, x.mc_count, x.essay_count, x.pass_percent, x.mode, x.draw_all, x.time_limit_min, x.format, x.exam_date::text exam_on,
              count(qq.*) FILTER (WHERE qq.qtype IN ('mc','match','select') AND qq.active AND NOT (qq.qtype='mc' AND qq.correct_index IS NULL))::int mc,
              count(qq.*) FILTER (WHERE qq.qtype IN ('essay','draw') AND qq.active)::int es,
              count(qq.*) FILTER (WHERE qq.active AND qq.qtype='mc' AND qq.correct_index IS NULL)::int pending,
              (SELECT count(*)::int FROM assignments a WHERE a.exam_id=x.id) given
         FROM exams x LEFT JOIN questions qq ON qq.exam_id=x.id
        WHERE x.department=$1 GROUP BY x.id ORDER BY x.milestone_day`, [d.name]),
    q('SELECT department FROM employees WHERE active'),
  ]);
  const staff = emps.filter((e) => deptKey(e.department) === deptKey(d.name)).length;
  return <DeptClient dept={d} exams={exams} staff={staff} />;
}
