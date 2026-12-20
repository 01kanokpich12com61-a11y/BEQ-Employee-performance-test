import { guard, randomDigits } from '@/lib/auth';
import { ok, bad, body } from '@/lib/http';
import { q, setSetting } from '@/lib/db';
import { setWebhook, testWebhook, lineConfigured, installRichMenu } from '@/lib/line';
import { appUrl } from '@/lib/util';

export async function POST(req) {
  const g = await guard(); if (g) return g;
  const b = await body(req);
  switch (b.action) {
    case 'set': {
      const allowed = { grace_days: /^\d{1,2}$/, notify_result: /^[01]$/, company_name: /^[^<>]{0,60}$/, form_no: /^[^<>]{0,60}$/, setup_hidden: /^[01]$/,
        hr_announcement: /^[\s\S]{0,1000}$/, remind_employee: /^[01]$/, hr_alert_each: /^[01]$/, hr_contact: /^[\s\S]{0,400}$/,
        appt_time: /^([01]\d|2[0-3])[:.][0-5]\d$/, appt_place: /^[^\n]{0,120}$/ };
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
    case 'richmenu': {
      if (!lineConfigured()) return bad('เชื่อม LINE OA ก่อน แล้วค่อยติดตั้งเมนู');
      const img = await fetch(`${appUrl()}/line-richmenu.jpg`, { cache: 'no-store' });
      if (!img.ok) return bad('โหลดรูปเมนูไม่สำเร็จ');
      const r = await installRichMenu(Buffer.from(await img.arrayBuffer()));
      if (!r.ok) return bad(r.error);
      await setSetting('richmenu_at', new Date().toISOString());
      return ok({ id: r.id });
    }
    default:
      return bad('คำสั่งไม่ถูกต้อง');
  }
}
