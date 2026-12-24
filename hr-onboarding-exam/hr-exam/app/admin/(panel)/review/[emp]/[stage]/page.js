import { notFound } from 'next/navigation';
import { getAdmin, isManager } from '@/lib/auth';
import { one } from '@/lib/db';
import { EVAL_STAGES, ATTEND } from '@/lib/evaluation';
import { loadEval, deptOf, canAct, canDecide, FLOW_LABEL, nextStep, FLOW, ratesAt } from '@/lib/evalFlow';
import { thDate } from '@/lib/util';
import ReviewClient from './ReviewClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ประเมินพนักงาน' };

export default async function ReviewPage({ params }) {
  const me = await getAdmin();
  const { emp: e, stage: s } = await params;
  const employeeId = Number(e), stage = Number(s);
  if (!Number.isInteger(employeeId) || !EVAL_STAGES.includes(stage)) notFound();
  const emp = await one(`SELECT id, emp_code, full_name, nickname, department, position, start_date::text start_date FROM employees WHERE id=$1`, [employeeId]);
  if (!emp) notFound();
  const [v, dept, exam] = await Promise.all([
    loadEval(employeeId, stage), deptOf(employeeId),
    one(`SELECT status, total_score, max_score FROM assignments WHERE employee_id=$1 AND milestone_day=$2 ORDER BY id DESC LIMIT 1`, [employeeId, stage]),
  ]);
  const flow = v?.flow || null;
  const manager = isManager(me.role);
  const mayAct = flow === 'coo' ? canDecide(me) : flow === 'hr' ? manager : ['sup1', 'sup2'].includes(flow) && canAct(me, flow, dept);
  // a head may open only evaluations of their own departments
  if (!manager && !canAct(me, 'sup1', dept) && !canAct(me, 'sup2', dept)) notFound();
  const steps = []; let k = 'self';
  while (k !== 'done') { steps.push(k); k = nextStep(k, dept); }
  const sign = (x) => (x ? { img: x.img || null, name: x.name || '', at: x.at || null } : null);
  const parts = [
    (v?.signs?.employee || v?.comments?.employee) && { who: 'ความเห็นของพนักงาน', ratings: v.scores?.employee || null, comment: v.comments?.employee, sign: sign(v.signs?.employee) },
    v?.scores?.supervisor && { who: 'หัวหน้าชั้นต้น', ratings: v.scores.supervisor, result: v.results?.supervisor, comment: v.comments?.supervisor, sign: sign(v.signs?.supervisor), ack: sign(v.signs?.ack1) },
    v?.scores?.top && { who: 'หัวหน้าชั้นสูงสุด', ratings: v.scores.top, result: v.results?.top, comment: v.comments?.top, sign: sign(v.signs?.top), ack: sign(v.signs?.ack2) },
    v?.signs?.admin && { who: 'HR / ฝ่ายบริหารสำนักงาน (ตรวจทาน)', comment: v.comments?.admin, sign: sign(v.signs.admin) },
    v?.signs?.coo && { who: 'COO (ผู้มีอำนาจอนุมัติ)', result: v.results?.coo, comment: v.comments?.coo, sign: sign(v.signs.coo) },
    v?.signs?.ack && { who: 'พนักงานเซ็นรับทราบผล', sign: sign(v.signs.ack) },
  ].filter(Boolean);
  return (
    <ReviewClient
      emp={{ ...emp, start: thDate(emp.start_date) }} stage={stage} flow={flow} flowLabel={flow ? FLOW_LABEL[flow] : 'ยังไม่เริ่ม (รอพนักงานส่งแบบทดสอบ)'}
      steps={steps.map((x) => ({ key: x, label: FLOW_LABEL[x], done: flow ? FLOW.indexOf(x) < FLOW.indexOf(flow) : false }))}
      parts={parts} mayAct={mayAct} rates={ratesAt(flow, dept)} canSkip={manager && !!flow && flow !== 'done'} manager={manager}
      exam={exam ? { status: exam.status, score: exam.total_score === null ? null : `${Number(exam.total_score)}/${Number(exam.max_score)}` } : null}
      attend={Object.fromEntries(ATTEND.map(([a]) => [a, v?.[a] === null || v?.[a] === undefined ? '' : String(Number(v[a]))]))}
      adminComment={v?.comments?.admin || ''}
      suggested={v?.results?.top || v?.results?.supervisor || null}
    />
  );
}
