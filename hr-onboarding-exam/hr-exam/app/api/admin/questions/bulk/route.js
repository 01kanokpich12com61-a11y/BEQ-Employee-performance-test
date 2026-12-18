import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { q } from '@/lib/db';

/**
 * Delete several questions at once. Questions already used in an exam are switched off instead,
 * so past results stay intact.
 */
export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { ids, action } = await body(req);
  if (action !== 'delete') return bad('ไม่รู้จักคำสั่งนี้');
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger);
  if (!list.length) return bad('ยังไม่ได้เลือกข้อ');
  const used = await q(
    `SELECT DISTINCT qq.id FROM questions qq
      WHERE qq.id = ANY($1::int[])
        AND (EXISTS (SELECT 1 FROM answers a WHERE a.question_id=qq.id)
             OR EXISTS (SELECT 1 FROM assignments s WHERE s.layout @> jsonb_build_array(jsonb_build_object('q', qq.id))))`,
    [list]
  );
  const keep = used.map((r) => r.id);
  if (keep.length) await q('UPDATE questions SET active=false WHERE id = ANY($1::int[])', [keep]);
  const del = list.filter((i) => !keep.includes(i));
  if (del.length) await q('DELETE FROM questions WHERE id = ANY($1::int[])', [del]);
  return ok({ deleted: del.length, deactivated: keep.length });
}
