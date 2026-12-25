import { guard, getAdmin } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { extendProbation, undoExtension } from '@/lib/probation';
import { one } from '@/lib/db';

// HR extends an employee's probation (ยืดระยะทดลองงาน), or takes back the latest extension.
export async function POST(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  if (!(await one('SELECT 1 FROM employees WHERE id=$1', [id]))) return bad('ไม่พบพนักงาน', 404);
  const me = await getAdmin();
  const { days, note } = await body(req);
  const r = await extendProbation(Number(id), days, String(note || '').trim().slice(0, 300), me?.name);
  return r.ok ? ok(r) : bad(r.error);
}

export async function DELETE(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const r = await undoExtension(Number(id));
  return r.ok ? ok(r) : bad(r.error);
}
