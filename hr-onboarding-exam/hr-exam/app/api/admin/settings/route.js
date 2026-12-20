import { guard, randomDigits } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { q, setSetting } from '@/lib/db';
import { setWebhook, testWebhook, lineConfigured } from '@/lib/line';
import { appUrl } from '@/lib/util';

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  switch (b.action) {
    case 'set': {
      const allowed = { grace_days: /^\d{1,2}$/, notify_result: /^[01]$/, company_name: /^[^<>]{0,60}$/, form_no: /^[^<>]{0,60}$/, setup_hidden: /^[01]$/ };
      if (!allowed[b.key] || !allowed[b.key].test(String(b.value))) return bad('ค่าไม่ถูกต้อง');
      await setSetting(b.key, b.value);
      return ok();
    }
    case 'hr_code': {
      await setSetting('hr_link_code', randomDigits(8));
      return ok();
    }
    case 'exec_code': {
      await setSetting('exec_link_code', randomDigits(8));
      return ok();
    }
    case 'hr_remove': {
      await q('DELETE FROM hr_recipients WHERE id=$1', [b.id]);
      return ok();
    }
    case 'webhook': {
      if (!lineConfigured()) return bad('ยังไม่ได้ตั้งค่า LINE_CHANNEL_SECRET และ LINE_CHANNEL_ACCESS_TOKEN');
      const url = `${appUrl()}/api/line/webhook`;
      const r1 = await setWebhook(url);
      if (!r1.ok) return bad(r1.error);
      const r2 = await testWebhook();
      if (!r2.ok) return bad(r2.error);
      return ok({ url, test: r2.data });
    }
    default:
      return bad('คำสั่งไม่ถูกต้อง');
  }
}
