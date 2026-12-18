import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { recordResults } from '@/lib/exam';

export async function POST(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const b = await body(req);
  try { return ok(await recordResults(Number(id), b.rows)); } catch (e) { return bad(e.message); }
}
