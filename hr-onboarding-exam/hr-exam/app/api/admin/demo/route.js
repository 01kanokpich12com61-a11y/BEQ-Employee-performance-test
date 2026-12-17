import { guard } from '@/lib/auth';
import { ok, bad, body, dbError } from '@/lib/http';
import { demoStatus, seedDemo, clearDemo } from '@/lib/demo';

export const maxDuration = 60;

export async function GET() {
  const g = await guard(); if (g) return g;
  return ok(await demoStatus());
}

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const { action } = await body(req);
  try {
    if (action === 'seed') return ok(await seedDemo());
    if (action === 'clear') return ok(await clearDemo());
    return bad('ไม่รู้จักคำสั่งนี้');
  } catch (e) { return dbError(e); }
}
