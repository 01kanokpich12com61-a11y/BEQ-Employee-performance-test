import { guard, getAdmin } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { recordResults } from '@/lib/exam';

export async function POST(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  try { return ok(await recordResults(Number(id), b.rows, (await getAdmin())?.name || 'HR')); } catch (e) { return bad(e.message); }
}
