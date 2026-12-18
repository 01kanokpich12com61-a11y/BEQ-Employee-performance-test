import { q, one } from './db';

/** The employee writes their own "ความเห็นสำหรับพนักงาน" after handing in the exam for an evaluation stage. */
export async function saveEmployeeComment(employeeId, stage, text) {
  const t = String(text || '').trim().slice(0, 1500);
  await q(
    `INSERT INTO evaluations (employee_id, stage, comments, updated_at)
     VALUES ($1, $2, jsonb_build_object('employee', $3::text), now())
     ON CONFLICT (employee_id, stage) DO UPDATE
       SET comments = evaluations.comments || jsonb_build_object('employee', $3::text), updated_at = now()`,
    [employeeId, stage, t]
  );
  return t;
}

export async function getEmployeeComment(employeeId, stage) {
  const r = await one(`SELECT comments->>'employee' AS c FROM evaluations WHERE employee_id=$1 AND stage=$2`, [employeeId, stage]);
  return r?.c || '';
}
