import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { q } from '@/lib/db';

const int = (v, min, max) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
};

export async function PUT(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  if (b.action === 'toggle') {
    await q('UPDATE exams SET active = NOT active WHERE id=$1', [id]);
    return ok();
  }
  const title = String(b.title || '').trim();
  if (!title) return bad('กรุณาใส่ชื่อแบบทดสอบ');
  const vals = [
    title,
    String(b.description || '').trim() || null,
    int(b.mc_count, 0, 200) ?? 0,
    int(b.essay_count, 0, 50) ?? 0,
    int(b.pass_percent, 0, 100) ?? 70,
    b.time_limit_min === '' || b.time_limit_min === null || b.time_limit_min === undefined ? null : int(b.time_limit_min, 1, 600),
    int(b.send_before_days, 0, 60) ?? 5,
    int(b.due_before_days, 0, 30) ?? 2,
  ];
  if (vals[7] >= vals[6] && vals[6] > 0) return bad('วันกำหนดส่งต้องอยู่หลังวันที่ส่งแบบทดสอบ (ส่งล่วงหน้าต้องมากกว่ากำหนดส่งก่อนครบ)');
  if (vals[2] + vals[3] === 0) return bad('ต้องมีจำนวนข้อสอบอย่างน้อย 1 ข้อ');
  await q(
    `UPDATE exams SET title=$2, description=$3, mc_count=$4, essay_count=$5, pass_percent=$6, time_limit_min=$7, send_before_days=$8, due_before_days=$9 WHERE id=$1`,
    [id, ...vals]
  );
  return ok();
}
