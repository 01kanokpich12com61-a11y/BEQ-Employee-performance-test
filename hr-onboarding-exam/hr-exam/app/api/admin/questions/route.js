import { guard } from '@/lib/auth';
import { ok, bad, body, dbError } from '@/lib/http';
import { cleanQuestion, insertQuestion } from '@/lib/questions';

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  if (!b.exam_id) return bad('ไม่ระบุแบบทดสอบ');
  const { data, error } = cleanQuestion(b, { allowNoAnswer: true });
  if (error) return bad(error);
  try { await insertQuestion(b.exam_id, data); return ok(); } catch (e) { return dbError(e); }
}
