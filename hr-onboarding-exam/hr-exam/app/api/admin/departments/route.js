import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { createDepartment } from '@/lib/departments';

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  try { return ok({ department: await createDepartment(b.name) }); } catch (e) { return bad(e.message); }
}
