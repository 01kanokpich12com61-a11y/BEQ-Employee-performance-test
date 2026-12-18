import { guard } from '@/lib/auth';
import { q, one } from '@/lib/db';
import { ok, bad, body, dbError } from '@/lib/http';
import { cleanFields } from '@/lib/evalForm';

export const maxDuration = 30;

export async function GET() {
  const g = await guard(); if (g) return g;
  const t = await one('SELECT file_name, pages, fields, extract(epoch from updated_at)::bigint v FROM eval_form WHERE id=1');
  return ok({ form: t ? { ...t, v: String(t.v) } : null });
}

// Upload: the browser turns each PDF page into an image and sends them here.
export async function POST(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  const pages = Array.isArray(b.pages) ? b.pages : [];
  if (!pages.length || pages.length > 8) return bad('ไฟล์ต้องมี 1–8 หน้า');
  const rows = [];
  for (const p of pages) {
    const m = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(String(p.data || ''));
    const w = Number(p.w), h = Number(p.h);
    if (!m || !(w > 50 && w < 3000 && h > 50 && h < 3000)) return bad('อ่านหน้ากระดาษไม่ได้ ลองไฟล์ PDF อื่น');
    rows.push({ mime: m[1], img: m[2], w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 });
  }
  try {
    await q('DELETE FROM eval_form_pages');
    for (let i = 0; i < rows.length; i++) await q('INSERT INTO eval_form_pages (page, mime, img) VALUES ($1,$2,$3)', [i, rows[i].mime, rows[i].img]);
    const meta = JSON.stringify(rows.map(({ w, h }) => ({ w, h })));
    const name = String(b.file_name || 'แบบประเมิน.pdf').slice(0, 120);
    // Keep boxes already placed (a revised version of the same form usually keeps its layout); drop those on pages that no longer exist.
    const old = await one('SELECT fields FROM eval_form WHERE id=1');
    const fields = JSON.stringify(cleanFields(old?.fields || [], rows.length));
    await q(`INSERT INTO eval_form (id, file_name, pages, fields, updated_at) VALUES (1,$1,$2,$3,now())
             ON CONFLICT (id) DO UPDATE SET file_name=$1, pages=$2, fields=$3, updated_at=now()`, [name, meta, fields]);
    return ok();
  } catch (e) { return dbError(e); }
}

export async function PUT(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  const t = await one('SELECT pages FROM eval_form WHERE id=1');
  if (!t) return bad('ยังไม่ได้อัปโหลดไฟล์แบบฟอร์ม');
  const fields = cleanFields(b.fields, t.pages.length);
  await q('UPDATE eval_form SET fields=$1 WHERE id=1', [JSON.stringify(fields)]);
  return ok({ count: fields.length });
}

export async function DELETE() {
  const g = await guard(); if (g) return g;
  await q('DELETE FROM eval_form_pages');
  await q('DELETE FROM eval_form');
  return ok();
}
