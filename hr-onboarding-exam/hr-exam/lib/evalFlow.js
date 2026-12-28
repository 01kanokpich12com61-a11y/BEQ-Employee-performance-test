import { cache } from 'react';
// Probation evaluation passed from person to person, per department:
//   self  พนักงานเขียนความเห็นของตนเองและเซ็น
// Items 1–10 are scored by both the หัวหน้าชั้นต้น and the หัวหน้าชั้นสูงสุด; the form prints the ชั้นสูงสุด's.
//   sup1  หัวหน้าชั้นต้นประเมิน
//   sup2  หัวหน้าชั้นสูงสุดประเมิน
//   hr    HR ตรวจทานและเซ็น (วันขาด/ลา ความเห็นฝ่ายบริหาร ใส่หรือไม่ก็ได้)
//   ceo   CEO ให้ความเห็นและเซ็น (ข้ามไปถ้ายังไม่มีบัญชี CEO หรือ CEO เป็นหัวหน้าชั้นสูงสุดของแผนกนี้อยู่แล้ว)
//   coo   COO เลือกผลการประเมิน (ผ่าน / ไม่ผ่าน / ทดลองงานต่อ) และเซ็น
//   ack   พนักงานเซ็นรับทราบผล ครั้งเดียวตอนท้าย → done; HR เก็บเอกสาร
// A level may have several heads: every one of them evaluates before it moves on (an HR/COO/CEO standing in moves it on).
// A step with nobody assigned in the department (no หัวหน้าชั้นต้น, say) is skipped.
// ack1/ack2 are the old per-supervisor acknowledgements, kept only for evaluations already sitting there.
// The printed form uses the หัวหน้าชั้นสูงสุด's scores and result (or the ชั้นต้น's while there is none).
import { q, one } from './db';
import { CRITERIA, ATTEND } from './evaluation';
import { isManager } from './auth';
import { entries, combine, LEVEL_OF } from './evalEntries';

export const FLOW = ['self', 'sup1', 'sup2', 'hr', 'ceo', 'coo', 'ack', 'done'];
const LEGACY = { ack1: 'sup1', ack2: 'sup2' };
/** Position in FLOW (an old ack1/ack2 counts as just after its supervisor). */
export const flowPos = (s) => FLOW.indexOf(LEGACY[s] || s) + (LEGACY[s] ? 0.5 : 0);
export const FLOW_LABEL = {
  self: 'พนักงานเขียนความเห็นและเซ็น', sup1: 'หัวหน้าชั้นต้นให้คะแนนและความเห็น', ack1: 'พนักงานเซ็นรับทราบผลจากหัวหน้าชั้นต้น',
  sup2: 'หัวหน้าชั้นสูงสุดให้คะแนนและความเห็น', ack2: 'พนักงานเซ็นรับทราบผลจากหัวหน้าชั้นสูงสุด', hr: 'HR ตรวจทานและเซ็น', ceo: 'CEO ให้ความเห็นและเซ็น', coo: 'COO พิจารณาผลและเซ็น', ack: 'พนักงานเซ็นรับทราบผล', done: 'ประเมินครบแล้ว',
};
/** Who signs at each step, and where the signature goes on the form. */
export const SIGN_KEY = { self: 'employee', sup1: 'supervisor', ack1: 'ack1', sup2: 'top', ack2: 'ack2', hr: 'admin', ceo: 'ceo', coo: 'coo', ack: 'ack' };
export const RESULTS = { pass: 'ผ่าน', continue: 'ทดลองงานต่อ', fail: 'ไม่ผ่าน' };
export const resultChoices = (stage) => (Number(stage) >= 60 ? ['pass', 'fail', 'continue'] : ['fail', 'continue']);

export async function deptOf(employeeId) {
  return one(`SELECT d.id, d.name, d.sup1, d.sup2, EXISTS (SELECT 1 FROM admin_users WHERE role='ceo' AND active) has_ceo,
    EXISTS (SELECT 1 FROM admin_users u WHERE u.role='ceo' AND u.active AND u.id = ANY(COALESCE(d.sup2, '{}'))) ceo_is_top FROM employees e LEFT JOIN departments d ON d.name = e.department WHERE e.id=$1`, [employeeId]);
}

/** The step after `step`, skipping steps nobody is assigned to. */
export function nextStep(step, dept) {
  for (let i = FLOW.indexOf(LEGACY[step] || step) + 1; i < FLOW.length; i++) {
    const s = FLOW[i];
    if (s === 'sup1' && !dept?.sup1?.length) continue;
    if (s === 'sup2' && !dept?.sup2?.length) continue;
    // no CEO account yet, or the CEO already evaluated as this department's หัวหน้าชั้นสูงสุด
    if (s === 'ceo' && dept && (dept.has_ceo === false || dept.ceo_is_top)) continue;
    return s;
  }
  return 'done';
}

/** May this back-office user act on this step? HR/COO/CEO/admin may always act (to step in for someone away). */
export function canAct(me, flow, dept) {
  if (!me) return false;
  if (isManager(me.role)) return true;
  if (flow === 'sup1') return (dept?.sup1 || []).includes(me.id);
  if (flow === 'sup2') return (dept?.sup2 || []).includes(me.id);
  return false;
}

/** The final decision is the COO's (the owner account may also act if there is no COO yet). */
export function canDecide(me) {
  return !!me && (me.role === 'coo' || !!me.owner);
}

/** The CEO's comment step (the owner account may also act if there is no CEO yet). */
export function canCeo(me) {
  return !!me && (me.role === 'ceo' || !!me.owner);
}

/** May `me` complete the evaluation's current step? */
export function mayComplete(me, flow, dept) {
  if (flow === 'coo') return canDecide(me);
  if (flow === 'ceo') return canCeo(me);
  if (flow === 'hr') return !!me && isManager(me.role);
  return ['sup1', 'sup2'].includes(flow) && canAct(me, flow, dept);
}

/** Does this step score items 1–10? */
export const ratesAt = (step) => step === 'sup1' || step === 'sup2';

export function cleanRatings(v) {
  if (!Array.isArray(v) || v.length !== CRITERIA.length) return null;
  const r = v.map((x) => Number(x));
  return r.every((x) => Number.isInteger(x) && x >= 1 && x <= 5) ? r : null;
}
export function cleanSign(v) {
  const s = String(v || '');
  return /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s) && s.length > 300 && s.length < 250000 ? s : null;
}
const text = (v, n = 1500) => String(v || '').trim().slice(0, n);

/** Start (or keep) the evaluation for this round once the employee has handed in the exam. */
export async function startFlow(employeeId, stage) {
  await q(
    `INSERT INTO evaluations (employee_id, stage, flow, flow_at, updated_at) VALUES ($1, $2, 'self', now(), now())
     ON CONFLICT (employee_id, stage) DO UPDATE SET flow = COALESCE(evaluations.flow, 'self'),
       flow_at = CASE WHEN evaluations.flow IS NULL THEN now() ELSE evaluations.flow_at END`,
    [employeeId, stage]
  );
}

export async function loadEval(employeeId, stage) {
  return one('SELECT * FROM evaluations WHERE employee_id=$1 AND stage=$2', [employeeId, stage]);
}

/**
 * Complete `step` and move on. `who` = { name, id? }. Only succeeds while the evaluation is still at that step,
 * so two people pressing at once cannot both sign. Returns { ok, next } or { error }.
 */
export async function completeStep({ employeeId, stage, step, who, input }) {
  const dept = await deptOf(employeeId);
  const sign = cleanSign(input.sign);
  if (!sign) return { error: 'กรุณาเซ็นชื่อในช่องลายเซ็นก่อนส่ง' };
  const signed = JSON.stringify({ img: sign, at: new Date().toISOString(), name: who.name || '', by: who.id ?? null });
  const key = SIGN_KEY[step];
  const next = nextStep(step, dept);
  const sets = ['signs = signs || jsonb_build_object($4::text, $5::jsonb)', 'flow = $6', 'flow_at = now()', 'updated_at = now()', 'updated_by = $7'];
  const args = [employeeId, stage, step, key, signed, next, who.name || null];
  const add = (sql, v) => { args.push(v); sets.push(sql.replaceAll('$X', `$${args.length}`)); };

  if (step === 'self') {
    // the employee writes their own comment and signs; only the supervisors score items 1–10
    if (!text(input.comment)) return { error: 'กรุณาเขียนความเห็นก่อนส่ง' };
    add(`comments = COALESCE(comments, '{}'::jsonb) || jsonb_build_object('employee', $X::text)`, text(input.comment));
  }
  if (step === 'sup1' || step === 'sup2') return rateStep({ employeeId, stage, step, who, input, dept, signed, next });
  if (step === 'ceo') {
    if (!text(input.comment)) return { error: 'กรุณาเขียนความเห็นก่อนเซ็น' };
    add(`comments = COALESCE(comments, '{}'::jsonb) || jsonb_build_object('ceo', $X::text)`, text(input.comment));
  }
  if (step === 'coo') {
    const result = resultChoices(stage).includes(input.result) ? input.result : null;
    if (!result) return { error: 'เลือกผลการประเมินก่อนเซ็น' };
    add(`results = results || jsonb_build_object('coo', $X::text)`, result);
    add('result = $X', result);
    add(`comments = COALESCE(comments, '{}'::jsonb) || jsonb_build_object('coo', $X::text)`, text(input.comment, 600));
  }
  if (step === 'hr') {
    for (const [k] of ATTEND) {
      const v = input[k] === '' || input[k] === null || input[k] === undefined ? null : Number(input[k]);
      if (v !== null && (!Number.isFinite(v) || v < 0 || v > 365)) return { error: 'จำนวนวันขาด/ลาไม่ถูกต้อง' };
      add(`${k} = $X`, k === 'warnings' && v !== null ? Math.round(v) : v);
    }
    add(`comments = COALESCE(comments, '{}'::jsonb) || jsonb_build_object('admin', $X::text)`, text(input.comment));
  }

  const r = await one(`UPDATE evaluations SET ${sets.join(', ')} WHERE employee_id=$1 AND stage=$2 AND flow=$3 RETURNING flow`, args);
  if (!r) return { error: 'ขั้นตอนนี้มีคนทำไปแล้ว กรุณาเปิดหน้านี้ใหม่' };
  if (next === 'ack') await askEmployeeToSign(employeeId, stage).catch(() => {});
  return { ok: true, next };
}

/** One head's evaluation at sup1/sup2; the level moves on once every head of it has signed. */
async function rateStep({ employeeId, stage, step, who, input, dept, signed, next }) {
  const ratings = cleanRatings(input.ratings);
  if (!ratings) return { error: 'ให้คะแนนให้ครบทั้ง 10 ข้อ' };
  const result = resultChoices(stage).includes(input.result) ? input.result : null;
  if (!result) return { error: 'เลือกผลการประเมินก่อนส่ง' };
  if (!text(input.comment)) return { error: 'กรุณาเขียนความเห็นก่อนส่ง' };
  const level = LEVEL_OF[step];
  const key = `${level}#${who.id ?? 0}`;
  const saved = await one(
    `UPDATE evaluations SET signs = signs || jsonb_build_object($4::text, $5::jsonb), scores = scores || jsonb_build_object($4::text, $6::jsonb),
            results = results || jsonb_build_object($4::text, $7::text), comments = COALESCE(comments, '{}'::jsonb) || jsonb_build_object($4::text, $8::text),
            updated_at = now(), updated_by = $9
      WHERE employee_id=$1 AND stage=$2 AND flow=$3 AND NOT (signs ? $4) RETURNING flow`,
    [employeeId, stage, step, key, signed, JSON.stringify(ratings), result, text(input.comment), who.name || null]);
  if (!saved) return { error: 'คุณประเมินขั้นนี้ไปแล้ว หรือขั้นนี้เปลี่ยนไปแล้ว กรุณาเปิดหน้านี้ใหม่' };
  // combine everyone's part so far; move on when the whole level has signed (or someone not on the list stood in)
  const v = await loadEval(employeeId, stage);
  const list = entries(v, level);
  const c = combine(list);
  const heads = (step === 'sup1' ? dept?.sup1 : dept?.sup2) || [];
  const all = !heads.includes(who.id) || heads.every((id) => v.signs?.[`${level}#${id}`]);
  const r = await one(
    `UPDATE evaluations SET scores = scores || jsonb_build_object($4::text, $5::jsonb), results = results || jsonb_build_object($4::text, $6::text),
            comments = COALESCE(comments, '{}'::jsonb) || jsonb_build_object($4::text, $7::text), signs = signs || jsonb_build_object($4::text, $8::jsonb),
            ratings = $5::jsonb, result = $6, flow = CASE WHEN $9 THEN $10 ELSE flow END, flow_at = CASE WHEN $9 THEN now() ELSE flow_at END
      WHERE employee_id=$1 AND stage=$2 AND flow=$3 RETURNING flow`,
    [employeeId, stage, step, level, JSON.stringify(c.ratings), c.result, c.comment, JSON.stringify(c.sign), all, next]);
  return { ok: true, next: r?.flow || next, waiting: all ? 0 : heads.filter((id) => !v.signs?.[`${level}#${id}`]).length };
}

/** Heads of this level who have not evaluated yet. */
export function pendingHeads(v, step, dept) {
  const level = LEVEL_OF[step];
  if (!level) return [];
  return ((step === 'sup1' ? dept?.sup1 : dept?.sup2) || []).filter((id) => !v?.signs?.[`${level}#${id}`]);
}

/** HR/COO/CEO moves a stuck evaluation on (someone is away); recorded as skipped, nothing is signed. */
export async function skipStep({ employeeId, stage, step, who }) {
  const dept = await deptOf(employeeId);
  const next = nextStep(step, dept);
  const r = await one(
    `UPDATE evaluations SET flow=$4, flow_at=now(), updated_at=now(), updated_by=$5,
            signs = signs || jsonb_build_object('skipped_' || $3::text, $6::jsonb)
      WHERE employee_id=$1 AND stage=$2 AND flow=$3 RETURNING flow`,
    [employeeId, stage, step, next, who.name || null, JSON.stringify({ at: new Date().toISOString(), name: who.name || '' })]
  );
  if (!r) return { error: 'ขั้นตอนนี้เปลี่ยนไปแล้ว กรุณาเปิดหน้านี้ใหม่' };
  if (next === 'ack') await askEmployeeToSign(employeeId, stage).catch(() => {});
  return { ok: true, next };
}

/** LINE to the employee once the COO has decided: open the link, read the result and sign. One push per round. */
async function askEmployeeToSign(employeeId, stage) {
  const { push, lineConfigured } = await import('./line');
  if (!lineConfigured()) return;
  const row = await one(
    `SELECT e.line_user_id, e.full_name, a.token FROM employees e
       LEFT JOIN LATERAL (SELECT token FROM assignments WHERE employee_id=e.id AND milestone_day=$2 ORDER BY id DESC LIMIT 1) a ON true
      WHERE e.id=$1 AND e.active`, [employeeId, stage]);
  if (!row?.line_user_id || !row.token) return;
  const { card, para } = await import('./lineCards');
  const { appUrl } = await import('./util');
  const r = await push(row.line_user_id, card({
    kicker: 'แบบประเมินทดลองงาน', title: `ผลประเมินระยะ ${stage} วันออกแล้ว`,
    body: [para('หัวหน้าและผู้บริหารประเมินครบแล้ว กรุณาเปิดดูผล แล้วเซ็นรับทราบ')],
    buttons: [{ label: 'ดูผลและเซ็นรับทราบ', uri: `${appUrl()}/exam/${row.token}` }],
    altText: `ผลประเมินระยะ ${stage} วันออกแล้ว กรุณาเซ็นรับทราบ`,
  }));
  await q('INSERT INTO notification_log (employee_id, kind, ok, detail) VALUES ($1, $2, $3, $4)',
    [employeeId, 'eval_ack', !!r.ok, `${stage} วัน · ผลประเมิน${r.ok ? '' : ' · ' + (r.error || '')}`]);
}

/**
 * Evaluations waiting for this person. mine: only those assigned to them (and the HR step for HR/admin);
 * otherwise managers see every evaluation still in progress.
 */
export const waitingFor = cache(async (me, opts) => waitingForImpl(me, opts));
async function waitingForImpl(me, { mine = true } = {}) {
  if (!me) return [];
  const manager = isManager(me.role);
  const hrStep = me.role === 'hr' || me.role === 'admin' || me.owner;
  return q(
    `SELECT v.employee_id, v.stage, v.flow, v.flow_at, e.full_name, e.emp_code, e.department, e.nickname
       FROM evaluations v JOIN employees e ON e.id=v.employee_id LEFT JOIN departments d ON d.name=e.department
      WHERE e.active AND v.flow IS NOT NULL AND v.flow <> 'done' AND (
        ($3 AND NOT $4)
        OR (v.flow='sup1' AND $1::int = ANY(COALESCE(d.sup1, '{}')) AND NOT (v.signs ? ('supervisor#' || $1::text)))
        OR (v.flow='sup2' AND $1::int = ANY(COALESCE(d.sup2, '{}')) AND NOT (v.signs ? ('top#' || $1::text)))
        OR (v.flow='hr' AND $2)
        OR (v.flow='coo' AND $5)
        OR (v.flow='ceo' AND $6))
      ORDER BY v.flow_at NULLS LAST, e.full_name`,
    [me.id ?? -1, hrStep, manager, mine, me.role === 'coo' || !!me.owner, me.role === 'ceo' || !!me.owner]
  );
}

/** For the 17:00 summary: per back-office user, how many evaluations wait for their signature. */
export async function evalCountsByUser() {
  const rows = await q(
    `SELECT u.id, count(*)::int n FROM evaluations v JOIN employees e ON e.id=v.employee_id
       LEFT JOIN departments d ON d.name=e.department
       JOIN admin_users u ON (v.flow='sup1' AND u.id = ANY(d.sup1) AND NOT (v.signs ? ('supervisor#' || u.id::text)))
         OR (v.flow='sup2' AND u.id = ANY(d.sup2) AND NOT (v.signs ? ('top#' || u.id::text))) OR (v.flow='coo' AND u.role='coo') OR (v.flow='ceo' AND u.role='ceo')
      WHERE e.active AND u.active GROUP BY u.id`);
  return Object.fromEntries(rows.map((r) => [r.id, r.n]));
}
