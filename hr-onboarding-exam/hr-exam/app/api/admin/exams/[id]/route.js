import { guard } from '@/lib/auth';
import { cleanIds } from '@/lib/graders';
import { ok, bad, body } from '@/lib/http';
import { q, one } from '@/lib/db';
import { hhmm } from '@/lib/util';
import { relayoutOpen, rescoreMc } from '@/lib/exam';
import { linkExam } from '@/lib/qlinks';

const int = (v, min, max) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
};

export async function PUT(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  if (b.action === 'rescore') return ok({ papers: await rescoreMc({ examId: Number(id) }) });
  if (b.action === 'autolink') return ok({ linked: await linkExam(Number(id)) });
  if (b.action === 'graders') {
    await q('UPDATE exams SET graders=$2 WHERE id=$1', [id, cleanIds(b.graders)]);
    return ok();
  }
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
    ['work', 'month'].includes(b.count_mode) ? b.count_mode : 'calendar',
    b.auto_send === false || b.auto_send === 'false' ? false : true,
    b.mode === 'hr' ? 'hr' : 'online',
    /^\d{4}-\d{2}-\d{2}$/.test(String(b.exam_date || '')) ? b.exam_date : null,
    String(b.format || '').trim().slice(0, 60) || null,
    Math.max(1, Math.min(10000, Number(b.full_score) || 100)),
    !(b.draw_all === false || b.draw_all === 'false'),
    !(b.shuffle === false || b.shuffle === 'false'),
    hhmm(b.open_time),
    hhmm(b.close_time),
    /^\d{4}-\d{2}-\d{2}$/.test(String(b.close_date || '')) ? b.close_date : null,
  ];
  if (vals[16] && vals[17] && vals[16] >= vals[17] && (!vals[18] || vals[18] === vals[11])) return bad('เวลาปิดรับคำตอบต้องหลังเวลาเริ่มสอบ');
  if (vals[18] && vals[11] && vals[18] < vals[11]) return bad('วันสิ้นสุดต้องไม่ก่อนวันสอบ');
  const before = await one('SELECT shuffle FROM exams WHERE id=$1', [id]);
  if (vals[7] > vals[6]) return bad('กำหนดส่งต้องไม่ก่อนวันที่ส่งแบบทดสอบ (ใส่เท่ากันได้ ถ้าต้องการให้ทำในวันเดียว)');
  if (vals[10] === 'online' && !vals[14] && vals[2] + vals[3] === 0) return bad('ต้องมีจำนวนข้อสอบอย่างน้อย 1 ข้อ');
  await q(
    `UPDATE exams SET title=$2, description=$3, mc_count=$4, essay_count=$5, pass_percent=$6, time_limit_min=$7, send_before_days=$8, due_before_days=$9, count_mode=$10, auto_send=$11,
       mode=$12, exam_date=COALESCE($13::date, exam_date), format=$14, full_score=$15, draw_all=$16, shuffle=$17,
       open_time=$18, close_time=$19, close_date=$20 WHERE id=$1`,
    [id, ...vals]
  );
  // a quarterly round's end date moves the deadline of papers not sent in yet
  if (vals[18]) await q("UPDATE assignments SET due_date=$2::date WHERE exam_id=$1 AND status IN ('pending','sent','in_progress')", [id, vals[18]]);
  // switched to bank order: papers already sent but not submitted get the new order too
  const relaid = before?.shuffle !== false && vals[15] === false ? await relayoutOpen(Number(id)) : 0;
  return ok({ relaid });
}

/** Delete an exam set with its questions. Refused once it has been given to anyone (results are kept). */
export async function DELETE(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const x = await q('SELECT department FROM exams WHERE id=$1', [id]);
  if (!x.length) return bad('ไม่พบชุดข้อสอบ');
  const used = await q('SELECT count(*)::int n FROM assignments WHERE exam_id=$1', [id]);
  if (used[0].n > 0) return bad(`ชุดนี้ส่งให้พนักงานไปแล้ว ${used[0].n} คน จึงลบไม่ได้ เพื่อเก็บผลสอบไว้ ใช้ "ปิดใช้งานชุดนี้" ในตั้งค่าแทน`);
  await q('DELETE FROM exams WHERE id=$1', [id]);
  const d = x[0].department ? await q('SELECT id FROM departments WHERE name=$1', [x[0].department]) : [];
  return ok({ department_id: d[0]?.id || null });
}
