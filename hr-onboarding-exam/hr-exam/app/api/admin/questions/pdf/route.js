import { guard } from '@/lib/auth';
import { ok, bad } from '@/lib/http';
import { pdfText } from '@/lib/pdftext';
import { parseExamText } from '@/lib/qparse';

export const maxDuration = 60;

/** Read an exam PDF and return the questions found, for HR to check and set answers before saving. */
export async function POST(req) {
  const g = await guard(); if (g) return g;
  let file;
  try { file = (await req.formData()).get('file'); } catch { return bad('อ่านไฟล์ไม่ได้'); }
  if (!file || typeof file.arrayBuffer !== 'function') return bad('ไม่พบไฟล์ PDF');
  if (file.size > 4 * 1024 * 1024) return bad('ไฟล์ใหญ่เกิน 4 MB แบ่งเป็นหลายไฟล์ หรือคัดลอกข้อความมาวางแทน');
  let res;
  try { res = await pdfText(await file.arrayBuffer()); } catch { return bad('เปิดไฟล์ PDF นี้ไม่ได้ ไฟล์อาจเสียหรือมีรหัสผ่าน'); }
  if (res.text.replace(/\s/g, '').length < 20) {
    return bad('ไม่พบตัวอักษรในไฟล์ PDF นี้ (อาจเป็นไฟล์สแกนเป็นรูปภาพ) ให้คัดลอกข้อความมาวางในช่อง "วางข้อความ" แทน');
  }
  const questions = parseExamText(res.text);
  return ok({ pages: res.pages, questions, text: res.text.slice(0, 50000) });
}
