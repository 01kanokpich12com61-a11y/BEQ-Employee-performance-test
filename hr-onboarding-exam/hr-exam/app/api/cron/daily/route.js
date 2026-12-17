import { NextResponse } from 'next/server';
import { runDaily } from '@/lib/exam';
import { q } from '@/lib/db';

export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export async function GET(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }
  const summary = await runDaily();
  await q("INSERT INTO notification_log(kind, ok, detail) VALUES ('cron', $1, $2)", [
    summary.errors.length === 0,
    JSON.stringify({ created: summary.created, sent: summary.sent, failed: summary.failed, reminders: summary.reminders, errors: summary.errors }),
  ]);
  return NextResponse.json({ ok: true, summary });
}
