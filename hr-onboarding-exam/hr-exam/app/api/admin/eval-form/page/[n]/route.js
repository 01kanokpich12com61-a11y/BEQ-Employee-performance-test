import { guard } from '@/lib/auth';
import { one } from '@/lib/db';

export async function GET(_req, { params }) {
  const g = await guard(); if (g) return g;
  const { n } = await params;
  if (!/^\d$/.test(n)) return new Response('not found', { status: 404 });
  const p = await one('SELECT mime, img FROM eval_form_pages WHERE page=$1', [Number(n)]);
  if (!p) return new Response('not found', { status: 404 });
  // The URL carries the upload version (?v=…), so a new upload gets a new URL.
  return new Response(Buffer.from(p.img, 'base64'), { headers: { 'content-type': p.mime, 'cache-control': 'private, max-age=31536000, immutable' } });
}
