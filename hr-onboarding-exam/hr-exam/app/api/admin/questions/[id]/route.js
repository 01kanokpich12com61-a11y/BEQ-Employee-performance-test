import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { cleanQuestion } from '@/lib/questions';
import { q, one } from '@/lib/db';
import { scoreLateKey, dropLateKey, repinOpen, rechoiceOpen, rescoreMc } from '@/lib/exam';

export async function PUT(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  if (b.action === 'refs_off') {
    // "this is not a reference to another question" (e.g. ระเบียบ ข้อ 5): unlink and stop suggesting it
    const r = await one('UPDATE questions SET refs_off = NOT refs_off, refs = CASE WHEN refs_off THEN refs ELSE NULL END WHERE id=$1 RETURNING refs_off', [id]);
    return r ? ok(r) : bad('ไม่พบข้อสอบ');
  }
  if (b.action === 'fixchoices') {
    const r = await one('UPDATE questions SET fixed_choices = NOT fixed_choices WHERE id=$1 RETURNING fixed_choices', [id]);
    if (!r) return bad('ไม่พบข้อสอบ');
    return ok({ fixed_choices: r.fixed_choices, papers: await rechoiceOpen(Number(id)) });
  }
  if (b.action === 'pin') {
    const r = await one('UPDATE questions SET pin = NOT pin WHERE id=$1 RETURNING pin, exam_id', [id]);
    if (!r) return bad('ไม่พบข้อสอบ');
    const moved = await repinOpen(r.exam_id);
    return ok({ pin: r.pin, moved });
  }
  if (b.action === 'toggle') {
    const r = await one('UPDATE questions SET active = NOT active WHERE id=$1 RETURNING active', [id]);
    // switched off while papers still wait for its answer key: stop counting it on those papers
    if (r && !r.active) await dropLateKey(Number(id));
    return ok();
  }
  const { data, error } = cleanQuestion(b, { allowNoAnswer: true });
  if (error) return bad(error);
  await q(
    'UPDATE questions SET qtype=$2, body=$3, choices=$4, correct_index=$5, points=$6, guideline=$7, media=$8, extra=$9 WHERE id=$1',
    [id, data.qtype, data.body, data.choices ? JSON.stringify(data.choices) : null, data.correct_index, data.points, data.guideline,
     data.media ? JSON.stringify(data.media) : null, data.extra ? JSON.stringify(data.extra) : null]
  );
  await scoreLateKey(Number(id));
  // the key may have changed: papers already sent in are scored again with it
  const scored = await rescoreMc({ questionId: Number(id) });
  return ok({ scored });
}

export async function DELETE(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  // Questions already answered are kept (deactivated) so past results stay intact.
  const used = await one('SELECT 1 FROM answers WHERE question_id=$1 LIMIT 1', [id]);
  const inLayout = await one(`SELECT 1 FROM assignments WHERE layout @> $1::jsonb LIMIT 1`, [JSON.stringify([{ q: Number(id) }])]);
  if (used || inLayout) {
    await q('UPDATE questions SET active=false WHERE id=$1', [id]);
    await dropLateKey(Number(id));
    return ok({ deactivated: true });
  }
  await q('DELETE FROM questions WHERE id=$1', [id]);
  return ok();
}

/** Set (or change) the answer of a multiple-choice question — used for questions imported without one. */
export async function PATCH(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  const x = await q('SELECT qtype, choices FROM questions WHERE id=$1', [id]);
  if (!x.length) return bad('ไม่พบข้อสอบ');
  const ci = Number(b.correct_index);
  if (x[0].qtype !== 'mc' || !Number.isInteger(ci) || ci < 0 || ci >= (x[0].choices || []).length) return bad('เฉลยไม่ถูกต้อง');
  await q('UPDATE questions SET correct_index=$2 WHERE id=$1', [id, ci]);
  // papers taken before this key existed are scored now (and finished if nothing else is waiting)
  await scoreLateKey(Number(id));
  // papers taken before the key was set or changed are scored again now
  const scored = await rescoreMc({ questionId: Number(id) });
  return ok({ id: Number(id), correct_index: ci, scored });
}
