// Probation extensions (ยืดระยะทดลองงาน). HR extends someone's probation by any number of days:
// - if the final round (119 days) has not been given yet, every probation round still to come moves
//   later by those days ('shift');
// - if it has, an extra final round is added at the new end of probation ('round'): the 119-day exam
//   again and a full evaluation, numbered by its day (119 + all days extended, e.g. 179).
// Extending again before that extra round is sent just moves it further.
import { FINAL, MAX_EXT } from './evaluation';
import { q, one } from './db';

export { FINAL, MAX_EXT, isEvalStage, isExtStage } from './evaluation';

/** rows: one employee's probation_ext rows → { shift, total, rounds: [stage…] }. */
export function summarize(rows = []) {
  let shift = 0, total = 0;
  const rounds = [];
  for (const r of rows) {
    total += Number(r.days);
    if (r.mode === 'shift') shift += Number(r.days);
    else if (r.stage) rounds.push(Number(r.stage));
  }
  return { shift, total, rounds, end: FINAL + total };
}

/** Every employee's extensions, by employee id. */
export async function allExtensions(employeeIds = null) {
  const rows = await q(
    `SELECT * FROM probation_ext ${employeeIds ? 'WHERE employee_id = ANY($1::int[])' : ''} ORDER BY employee_id, id`,
    employeeIds ? [employeeIds] : []);
  const by = {};
  for (const r of rows) (by[r.employee_id] ||= []).push(r);
  return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, { ...summarize(v), rows: v }]));
}

/** Extend one employee's probation by `days`. */
export async function extendProbation(employeeId, days, note, by) {
  days = Math.round(Number(days));
  if (!Number.isFinite(days) || days < 1) return { error: 'ใส่จำนวนวันที่ยืด (อย่างน้อย 1 วัน)' };
  const rows = await q('SELECT * FROM probation_ext WHERE employee_id=$1 ORDER BY id', [employeeId]);
  const s = summarize(rows);
  if (s.total + days > MAX_EXT) return { error: `ยืดรวมได้ไม่เกิน ${MAX_EXT} วัน (ตอนนี้ยืดไปแล้ว ${s.total} วัน)` };
  const lastRound = rows.filter((r) => r.mode === 'round').at(-1);
  // the round that currently ends probation, and whether it has been handed out already
  const endStage = lastRound ? Number(lastRound.stage) : FINAL;
  const given = await one(
    "SELECT 1 FROM assignments WHERE employee_id=$1 AND milestone_day=$2 AND status <> 'expired' LIMIT 1", [employeeId, endStage]);
  if (!given && lastRound) {
    // the extra round is not out yet: move it further
    await q('UPDATE probation_ext SET days = days + $2, stage = stage + $2, note = COALESCE($3, note) WHERE id=$1', [lastRound.id, days, note || null]);
    return { ok: true, mode: 'round', stage: Number(lastRound.stage) + days };
  }
  const mode = given ? 'round' : 'shift';
  const stage = mode === 'round' ? FINAL + s.total + days : null;
  await q('INSERT INTO probation_ext (employee_id, days, mode, stage, note, created_by) VALUES ($1,$2,$3,$4,$5,$6)',
    [employeeId, days, mode, stage, note || null, by || null]);
  return { ok: true, mode, stage };
}

/** Undo the latest extension, as long as nothing has been sent because of it. */
export async function undoExtension(employeeId) {
  const last = await one('SELECT * FROM probation_ext WHERE employee_id=$1 ORDER BY id DESC LIMIT 1', [employeeId]);
  if (!last) return { error: 'ยังไม่มีการยืดทดลองงาน' };
  if (last.mode === 'round' && await one('SELECT 1 FROM assignments WHERE employee_id=$1 AND milestone_day=$2', [employeeId, last.stage])) {
    return { error: `ส่งแบบทดสอบรอบ ${last.stage} วันไปแล้ว ยกเลิกการยืดไม่ได้` };
  }
  await q('DELETE FROM probation_ext WHERE id=$1', [last.id]);
  return { ok: true };
}
