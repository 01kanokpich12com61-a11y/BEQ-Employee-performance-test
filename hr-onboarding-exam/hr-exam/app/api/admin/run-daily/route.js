import { guard } from '@/lib/auth';
import { ok, body } from '@/lib/http';
import { runDaily } from '@/lib/exam';

export const maxDuration = 300;

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { dryRun } = await body(req);
  const summary = await runDaily({ dryRun: !!dryRun });
  return ok({ summary });
}
