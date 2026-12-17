import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { q } from '@/lib/db';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Add or rename a holiday. Body: { d: 'YYYY-MM-DD', name }
export async function POST(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  const d = String(b.d || '');
  const name = String(b.name || '').trim();
  if (!ISO.test(d)) return bad('กรุณาเลือกวันที่');
  if (!name) return bad('กรุณาใส่ชื่อวันหยุด');
  await q('INSERT INTO holidays (d, name) VALUES ($1::date, $2) ON CONFLICT (d) DO UPDATE SET name=EXCLUDED.name', [d, name.slice(0, 120)]);
  return ok();
}

// Remove a holiday. Body: { d }
export async function DELETE(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  if (!ISO.test(String(b.d || ''))) return bad('วันที่ไม่ถูกต้อง');
  await q('DELETE FROM holidays WHERE d=$1::date', [b.d]);
  return ok();
}
