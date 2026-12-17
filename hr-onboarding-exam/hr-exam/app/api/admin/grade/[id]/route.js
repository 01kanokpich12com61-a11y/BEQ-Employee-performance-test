import { guard } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { gradeAssignment } from '@/lib/exam';

export async function POST(req, { params }) {
  const g = await guard(); if (g) return g;
  const { id } = await params;
  const { scores, note, grader } = await body(req);
  const r = await gradeAssignment(Number(id), scores, note, String(grader || '').trim() || 'HR');
  return r.ok ? ok(r) : bad(r.error);
}
