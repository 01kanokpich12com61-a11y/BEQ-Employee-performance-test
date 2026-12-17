import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

// Health check: where the function runs, which DB region it talks to, and how long a query takes.
export async function GET() {
  const host = (process.env.DATABASE_URL || '').split('@')[1]?.split('/')[0] || '';
  const dbRegion = (host.match(/\.([a-z]{2}-[a-z]+-\d)\.aws/) || host.match(/\.(?:c-\d+\.)?([a-z0-9-]+)\.(?:aws|azure)/) || [])[1] || 'unknown';
  const t = [];
  try {
    for (let i = 0; i < 3; i++) { const s = Date.now(); await q('SELECT 1'); t.push(Date.now() - s); }
  } catch { return Response.json({ ok: false, fn: process.env.VERCEL_REGION || null, db: dbRegion }, { status: 500 }); }
  return Response.json({ ok: true, fn: process.env.VERCEL_REGION || null, db: dbRegion, query_ms: t });
}
