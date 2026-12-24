import { ok, bad, body } from '@/lib/http';
import { getAdmin, isManager } from '@/lib/auth';
import { EVAL_STAGES } from '@/lib/evaluation';
import { loadEval, deptOf, canAct, canDecide, completeStep, skipStep } from '@/lib/evalFlow';

// หัวหน้าชั้นต้น / ชั้นสูงสุด / HR complete their step of an employee's evaluation; HR, COO and CEO may skip a stuck step.
export async function POST(req, { params }) {
  const me = await getAdmin();
  if (!me) return bad('กรุณาเข้าสู่ระบบ', 401);
  const { emp, stage } = await params;
  const employeeId = Number(emp), st = Number(stage);
  if (!Number.isInteger(employeeId) || !EVAL_STAGES.includes(st)) return bad('ไม่พบแบบประเมิน', 404);
  const v = await loadEval(employeeId, st);
  if (!v?.flow) return bad('แบบประเมินนี้ยังไม่เริ่ม (พนักงานต้องส่งแบบทดสอบก่อน)');
  const b = await body(req);
  if (b.step !== v.flow) return bad('ขั้นตอนเปลี่ยนไปแล้ว กรุณาเปิดหน้านี้ใหม่', 409);
  const who = { name: me.name, id: me.owner ? null : me.id };
  if (b.action === 'skip') {
    if (!isManager(me.role)) return bad('เฉพาะ HR, COO หรือ CEO', 403);
    const r = await skipStep({ employeeId, stage: st, step: v.flow, who });
    return r.ok ? ok(r) : bad(r.error);
  }
  if (b.action === 'submit') {
    const dept = await deptOf(employeeId);
    if (v.flow === 'coo' ? !canDecide(me) : v.flow === 'hr' ? !isManager(me.role) : !['sup1', 'sup2'].includes(v.flow) || !canAct(me, v.flow, dept)) {
      return bad('ขั้นตอนนี้ไม่ได้มอบหมายให้คุณ', 403);
    }
    const r = await completeStep({ employeeId, stage: st, step: v.flow, who, input: b });
    return r.ok ? ok(r) : bad(r.error);
  }
  return bad('คำสั่งไม่ถูกต้อง');
}
