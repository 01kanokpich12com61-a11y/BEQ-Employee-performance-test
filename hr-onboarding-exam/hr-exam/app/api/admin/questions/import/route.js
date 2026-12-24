import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { cleanQuestion, insertQuestion } from '@/lib/questions';

export const maxDuration = 60;

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { exam_id, rows, allow_no_answer, dryRun } = await body(req);
  if (!exam_id) return bad('ไม่ระบุแบบทดสอบ');
  if (!Array.isArray(rows) || !rows.length) return bad('ไม่พบข้อมูลในไฟล์');
  if (rows.length > 1000) return bad('นำเข้าได้ครั้งละไม่เกิน 1,000 ข้อ');
  if (dryRun) {
    return ok({ checks: rows.map((r) => { const { error } = cleanQuestion(r || {}, { allowNoAnswer: !!allow_no_answer }); return error ? { error } : { status: 'new' }; }) });
  }
  let created = 0;
  const errors = [];
  for (let i = 0; i < rows.length; i++) {
    const { data, error } = cleanQuestion(rows[i] || {}, { allowNoAnswer: !!allow_no_answer });
    if (error) { errors.push(`แถว ${i + 2}: ${error}`); continue; }
    try { await insertQuestion(exam_id, data); created++; } catch (e) { errors.push(`แถว ${i + 2}: ${e.message}`); }
  }
  const pending = allow_no_answer ? rows.filter((r) => r && r.qtype === 'mc' && (r.correct_index === null || r.correct_index === undefined)).length : 0;
  return ok({ created, errors, pending });
}
