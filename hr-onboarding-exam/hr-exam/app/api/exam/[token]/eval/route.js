import { ok, bad, body } from '@/lib/http';
import { one } from '@/lib/db';
import { EVAL_STAGES } from '@/lib/evaluation';
import { FLOW_LABEL, flowPos, startFlow, loadEval, completeStep, deptOf, nextStep } from '@/lib/evalFlow';

export const dynamic = 'force-dynamic';

async function find(token) {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) return null;
  return one(`SELECT a.employee_id, a.milestone_day stage, a.status, e.full_name FROM assignments a JOIN employees e ON e.id=a.employee_id WHERE a.token=$1`, [token]);
}

/** What the employee sees for this round's evaluation: their own part, a supervisor's part to sign for, or the status. */
export async function GET(_req, { params }) {
  const { token } = await params;
  const a = await find(token);
  if (!a || !EVAL_STAGES.includes(a.stage)) return bad('ไม่พบแบบประเมิน', 404);
  if (!['submitted', 'graded'].includes(a.status)) return ok({ flow: null });
  const v = await loadEval(a.employee_id, a.stage);
  const dept = await deptOf(a.employee_id);
  const flow = v?.flow || 'self';
  const out = { flow, stage: a.stage, label: FLOW_LABEL[flow], name: a.full_name, comment: v?.comments?.employee || '' };
  if (v?.scores?.employee) out.mine = { ratings: v.scores.employee, comment: v.comments?.employee || '' };
  if (['ack', 'ack1', 'ack2', 'done'].includes(flow)) {
    // everyone's part, for the employee to read before signing (and to look back on afterwards)
    const part = (k, who) => (v.signs?.[k] || v.scores?.[k]) && {
      who, by: v.signs?.[k]?.name || '', ratings: v.scores?.[k] || null, result: v.results?.[k] || null, comment: v.comments?.[k] || '' };
    const keys = flow === 'ack1' ? [['supervisor', 'หัวหน้าชั้นต้น']] : flow === 'ack2' ? [['top', 'หัวหน้าชั้นสูงสุด']]
      : [['supervisor', 'หัวหน้าชั้นต้น'], ['top', 'หัวหน้าชั้นสูงสุด'], ['coo', 'COO (ผู้มีอำนาจอนุมัติ)']];
    out.reviews = keys.map(([k, w]) => part(k, w)).filter(Boolean);
    out.final = flow === 'ack1' || flow === 'ack2' ? null : v.results?.coo || v.result || null;
  }
  // the steps still ahead, for a small progress line
  const steps = []; let s = 'self';
  while (s !== 'done') { steps.push(s); s = nextStep(s, dept); }
  out.steps = steps.map((x) => ({ key: x, label: FLOW_LABEL[x], done: flowPos(x) < flowPos(flow) }));
  return ok(out);
}

export async function POST(req, { params }) {
  const { token } = await params;
  const a = await find(token);
  if (!a || !EVAL_STAGES.includes(a.stage)) return bad('ไม่พบแบบประเมิน', 404);
  if (!['submitted', 'graded'].includes(a.status)) return bad('ส่งแบบทดสอบก่อน แล้วจึงเขียนความเห็น');
  const b = await body(req);
  if (b.action === 'self') {
    await startFlow(a.employee_id, a.stage);
    const r = await completeStep({ employeeId: a.employee_id, stage: a.stage, step: 'self', who: { name: a.full_name }, input: b });
    return r.ok ? ok(r) : bad(r.error);
  }
  if (b.action === 'ack') {
    const v = await loadEval(a.employee_id, a.stage);
    if (!['ack', 'ack1', 'ack2'].includes(v?.flow)) return bad('ตอนนี้ยังไม่มีผลประเมินให้เซ็นรับทราบ');
    const r = await completeStep({ employeeId: a.employee_id, stage: a.stage, step: v.flow, who: { name: a.full_name }, input: b });
    return r.ok ? ok(r) : bad(r.error);
  }
  return bad('คำสั่งไม่ถูกต้อง');
}
