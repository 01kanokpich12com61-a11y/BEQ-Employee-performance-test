import { q } from './db';
import { suggestLinks } from './qrefs';

const COLS = 'id, body, choices, guideline, refs, refs_off';

/** Save suggested links for questions that have none yet (never touches ones HR marked "not a reference"). */
async function save(sugg, onlyEmpty = true, rows = []) {
  const have = Object.fromEntries(rows.map((r) => [r.id, r]));
  let n = 0;
  for (const [id, refs] of Object.entries(sugg)) {
    const r = have[id];
    if (r?.refs_off || (onlyEmpty && r?.refs?.length)) continue;
    await q('UPDATE questions SET refs=$2 WHERE id=$1', [Number(id), JSON.stringify(refs)]);
    n++;
  }
  return n;
}

/** Right after an import: "ข้อ 12" in the file means the 12th question of that file. */
export async function linkBatch(ids) {
  if (!ids?.length) return 0;
  const rows = await q(`SELECT ${COLS} FROM questions WHERE id = ANY($1::int[]) ORDER BY id`, [ids]);
  return save(suggestLinks(rows), true, rows);
}

/** Whole set: "ข้อ 12" means bank number 12 (12th active question, in bank order). */
export async function linkExam(examId) {
  const rows = await q(`SELECT ${COLS} FROM questions WHERE exam_id=$1 AND active ORDER BY id`, [examId]);
  return save(suggestLinks(rows), true, rows);
}

/** Links the set could still get (shown to HR as a suggestion). */
export async function pendingLinks(examId) {
  const rows = await q(`SELECT ${COLS} FROM questions WHERE exam_id=$1 AND active ORDER BY id`, [examId]);
  const s = suggestLinks(rows);
  return rows.filter((r) => s[r.id] && !r.refs?.length && !r.refs_off).map((r) => ({ id: r.id, refs: s[r.id] }));
}
