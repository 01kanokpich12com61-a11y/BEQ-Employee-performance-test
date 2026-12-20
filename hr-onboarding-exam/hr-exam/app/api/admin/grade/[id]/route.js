import { guard, getAdmin } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { gradeAssignment } from '@/lib/exam';

export async function POST(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const { scores, note } = await body(req);
  // Recorded under the logged-in person's name, so it is clear who graded.
  const me = await getAdmin();
  const r = await gradeAssignment(Number(id), scores, note, me?.name || 'HR');
  return r.ok ? ok(r) : bad(r.error);
}
