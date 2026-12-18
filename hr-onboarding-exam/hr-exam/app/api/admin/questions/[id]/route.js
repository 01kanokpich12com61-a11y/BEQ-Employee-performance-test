import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { cleanQuestion } from '@/lib/questions';
import { q, one } from '@/lib/db';

export async function PUT(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  if (b.action === 'toggle') {
    await q('UPDATE questions SET active = NOT active WHERE id=$1', [id]);
    return ok();
  }
  const { data, error } = cleanQuestion(b);
  if (error) return bad(error);
  await q(
    'UPDATE questions SET qtype=$2, body=$3, choices=$4, correct_index=$5, points=$6, guideline=$7, media=$8, extra=$9 WHERE id=$1',
    [id, data.qtype, data.body, data.choices ? JSON.stringify(data.choices) : null, data.correct_index, data.points, data.guideline,
     data.media ? JSON.stringify(data.media) : null, data.extra ? JSON.stringify(data.extra) : null]
  );
  return ok();
}

export async function DELETE(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  // Questions already answered are kept (deactivated) so past results stay intact.
  const used = await one('SELECT 1 FROM answers WHERE question_id=$1 LIMIT 1', [id]);
  const inLayout = await one(`SELECT 1 FROM assignments WHERE layout @> $1::jsonb LIMIT 1`, [JSON.stringify([{ q: Number(id) }])]);
  if (used || inLayout) {
    await q('UPDATE questions SET active=false WHERE id=$1', [id]);
    return ok({ deactivated: true });
  }
  await q('DELETE FROM questions WHERE id=$1', [id]);
  return ok();
}
