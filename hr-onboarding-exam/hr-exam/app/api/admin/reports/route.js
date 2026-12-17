import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { sendReport } from '@/lib/report';

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { date, milestone } = await body(req);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !Number.isInteger(Number(milestone))) return bad('ข้อมูลไม่ถูกต้อง');
  const r = await sendReport(date, Number(milestone), { force: true });
  if (r.empty) return bad('ไม่มีพนักงานในรายงานนี้');
  if (!r.sent) return bad(r.errors?.[0] || 'ยังไม่มีผู้บริหารลงทะเบียนรับรายงานทาง LINE (ตั้งค่า / LINE)');
  return ok(r);
}
