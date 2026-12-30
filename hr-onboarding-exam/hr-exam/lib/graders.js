import { q, one } from './db';

/**
 * Who grades an exam's written answers: the exam set's own graders if any were chosen,
 * else its department's graders. Empty means HR grades it. (SQL expression over exams x.)
 */
export const GRADERS_OF_X = `COALESCE(NULLIF(x.graders, '{}'::int[]), (SELECT d.graders FROM departments d WHERE d.name = x.department LIMIT 1), '{}'::int[])`;

/** May this back-office user grade this assignment? Everyone but graders may; graders only their own. */
export async function canGrade(me, assignmentId) {
  if (!me) return false;
  if (me.role !== 'grader') return true;
  const r = await one(`SELECT $2 = ANY(${GRADERS_OF_X}) ok FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE a.id=$1`, [assignmentId, me.id]);
  return !!r?.ok;
}

/** Names of whoever grades this exam set's written answers ("ฝ่าย HR" when nobody was chosen). */
export async function graderLabel(examId) {
  const r = await one(`SELECT (SELECT string_agg(u.display_name, ', ' ORDER BY u.display_name) FROM admin_users u
                         WHERE u.active AND u.id = ANY(${GRADERS_OF_X})) n FROM exams x WHERE x.id=$1`, [examId]);
  return r?.n || 'ฝ่าย HR';
}

/** Back-office people who can be chosen as graders. */
export async function graderChoices() {
  return q("SELECT id, display_name, role FROM admin_users WHERE active ORDER BY CASE role WHEN 'grader' THEN 0 WHEN 'ceo' THEN 1 WHEN 'coo' THEN 2 ELSE 3 END, display_name");
}

export async function namesOf(ids = []) {
  if (!ids?.length) return [];
  const rows = await q('SELECT id, display_name FROM admin_users WHERE id = ANY($1::int[])', [ids]);
  const by = Object.fromEntries(rows.map((r) => [r.id, r.display_name]));
  return ids.map((i) => by[i]).filter(Boolean);
}

export function cleanIds(v) {
  return [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20);
}
