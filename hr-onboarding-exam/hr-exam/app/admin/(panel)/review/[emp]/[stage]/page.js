import { notFound } from 'next/navigation';
import { getAdmin, isManager } from '@/lib/auth';
import { one, q } from '@/lib/db';
import { isEvalStage, ATTEND } from '@/lib/evaluation';
import { loadEval, deptOf, canAct, canDecide, FLOW_LABEL, nextStep, flowPos, ratesAt, pendingHeads, mayComplete } from '@/lib/evalFlow';
import { entries, LEVEL_OF, LEVEL_TH } from '@/lib/evalEntries';
import { thDate } from '@/lib/util';
import ReviewClient from './ReviewClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ประเมินพนักงาน' };

export default async function ReviewPage({ params }) {
  const me = await getAdmin();
  const { emp: e, stage: s } = await params;
  const employeeId = Number(e), stage = Number(s);
  if (!Number.isInteger(employeeId) || !isEvalStage(stage)) notFound();
  const emp = await one(`SELECT id, emp_code, name_title, full_name, nickname, department, position, start_date::text start_date FROM employees WHERE id=$1`, [employeeId]);
  if (!emp) notFound();
  const [v, dept, exam] = await Promise.all([
    loadEval(employeeId, stage), deptOf(employeeId),
    one(`SELECT status, total_score, max_score FROM assignments WHERE employee_id=$1 AND milestone_day=$2 ORDER BY id DESC LIMIT 1`, [employeeId, stage]),
  ]);
  const flow = v?.flow || null;
  const manager = isManager(me.role);
  const mine = LEVEL_OF[flow] && v?.signs?.[`${LEVEL_OF[flow]}#${me.owner ? 0 : me.id}`];
  const mayAct = mayComplete(me, flow, dept) && !mine;
  // several heads at this level: who has evaluated, who is still to
  const pend = pendingHeads(v, flow, dept);
  const heads = ((flow === 'sup1' ? dept?.sup1 : flow === 'sup2' ? dept?.sup2 : null) || []);
  const pendNames = pend.length ? (await q('SELECT display_name FROM admin_users WHERE id = ANY($1) ORDER BY display_name', [pend])).map((x) => x.display_name) : [];
  const progress = heads.length > 1 ? ` · ประเมินแล้ว ${heads.length - pend.length}/${heads.length} คน${pendNames.length ? ` · รอ ${pendNames.join(', ')}` : ''}` : '';
  // a head may open only evaluations of their own departments
  if (!manager && !canAct(me, 'sup1', dept) && !canAct(me, 'sup2', dept)) notFound();
  const steps = []; let k = 'self';
  while (k !== 'done') { steps.push(k); k = nextStep(k, dept); }
  const sign = (x) => (x ? { img: x.img || null, name: x.name || '', at: x.at || null } : null);
  const parts = [
    (v?.signs?.employee || v?.comments?.employee) && { who: 'ความเห็นของพนักงาน', ratings: v.scores?.employee || null, comment: v.comments?.employee, sign: sign(v.signs?.employee) },
    ...['supervisor', 'top'].flatMap((lv) => entries(v, lv).map((x) => ({
      who: `${LEVEL_TH[lv]}${x.sign?.name ? ` · ${x.sign.name}` : ''}`, ratings: x.ratings, result: x.result, comment: x.comment, sign: sign(x.sign),
      ack: x.key === lv ? sign(v.signs?.[lv === 'supervisor' ? 'ack1' : 'ack2']) : null }))),
    v?.signs?.admin && { who: 'HR / ฝ่ายบริหารสำนักงาน (ตรวจทาน)', comment: v.comments?.admin, sign: sign(v.signs.admin) },
    v?.signs?.ceo && { who: 'CEO', comment: v.comments?.ceo, sign: sign(v.signs.ceo) },
    v?.signs?.coo && { who: 'COO (ผู้มีอำนาจอนุมัติ)', result: v.results?.coo, comment: v.comments?.coo, sign: sign(v.signs.coo) },
    v?.signs?.ack && { who: 'พนักงานเซ็นรับทราบผล', sign: sign(v.signs.ack) },
  ].filter(Boolean);
  return (
    <ReviewClient
      nextWho={flow === 'hr' && nextStep('hr', dept) === 'ceo' ? 'CEO' : 'COO'}
      emp={{ ...emp, start: thDate(emp.start_date) }} stage={stage} flow={flow} flowLabel={flow ? FLOW_LABEL[flow] + progress : 'ยังไม่เริ่ม (รอพนักงานส่งแบบทดสอบ)'} doneMine={!!mine}
      steps={steps.map((x) => ({ key: x, label: FLOW_LABEL[x], done: flow ? flowPos(x) < flowPos(flow) : false }))}
      parts={parts} mayAct={mayAct} rates={ratesAt(flow, dept)} canSkip={manager && !!flow && flow !== 'done'} manager={manager}
      exam={exam ? { status: exam.status, score: exam.total_score === null ? null : `${Number(exam.total_score)}/${Number(exam.max_score)}` } : null}
      attend={Object.fromEntries(ATTEND.map(([a]) => [a, v?.[a] === null || v?.[a] === undefined ? '' : String(Number(v[a]))]))}
      adminComment={v?.comments?.admin || ''}
      suggested={v?.results?.top || v?.results?.supervisor || null}
    />
  );
}
