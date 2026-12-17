import { NextResponse } from 'next/server';
import { verifySignature, reply, text, getProfile } from '@/lib/line';
import { q, one, getSetting } from '@/lib/db';
import { sendAssignment } from '@/lib/exam';
import { examLink, thDate, fmtScore, STATUS_TH } from '@/lib/util';

export const maxDuration = 60;

const MENU = ['แบบทดสอบของฉัน', 'ผลสอบของฉัน', 'วิธีผูกบัญชี'];

export async function POST(req) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get('x-line-signature'))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let payload;
  try { payload = JSON.parse(raw); } catch { return NextResponse.json({ ok: true }); }
  for (const ev of payload.events || []) {
    try { await handle(ev); } catch (e) { console.error('webhook event error', e); }
  }
  return NextResponse.json({ ok: true });
}

async function handle(ev) {
  const userId = ev.source?.userId;
  if (!userId || ev.source?.type !== 'user') return;

  if (ev.type === 'follow') {
    const emp = await one('SELECT full_name FROM employees WHERE line_user_id=$1', [userId]);
    return reply(ev.replyToken, text(
      emp
        ? `ยินดีต้อนรับกลับคุณ${emp.full_name} 🙏 ระบบจะแจ้งแบบทดสอบให้ทาง LINE นี้`
        : 'ยินดีต้อนรับ 🙏\nกรุณาพิมพ์ "รหัสผูกบัญชี 6 หลัก" ที่ได้รับจากฝ่าย HR เพื่อเชื่อม LINE กับข้อมูลพนักงาน แล้วระบบจะส่งแบบทดสอบให้อัตโนมัติตามอายุงาน',
      MENU
    ));
  }
  if (ev.type !== 'message' || ev.message?.type !== 'text') return;
  const msg = ev.message.text.trim();
  const digits = msg.replace(/[\s-]/g, '');

  // HR registration: "HR 12345678"  ·  Executive registration: "ผู้บริหาร 12345678" or "EXEC 12345678"
  const regMatch = msg.match(/^(hr|exec|ผู้บริหาร)\s*(\d{8})$/i);
  if (regMatch) {
    const role = regMatch[1].toLowerCase() === 'hr' ? 'hr' : 'exec';
    const code = await getSetting(role === 'hr' ? 'hr_link_code' : 'exec_link_code');
    if (!code || code !== regMatch[2]) return reply(ev.replyToken, text('รหัสลงทะเบียนไม่ถูกต้อง สอบถามฝ่าย HR'));
    const prof = await getProfile(userId);
    await q(
      `INSERT INTO hr_recipients(line_user_id, display_name, role) VALUES ($1,$2,$3)
       ON CONFLICT (line_user_id) DO UPDATE SET display_name=EXCLUDED.display_name, role=EXCLUDED.role`,
      [userId, prof?.displayName || null, role]
    );
    return reply(ev.replyToken, text(role === 'hr'
      ? '✅ ลงทะเบียนผู้ตรวจ (HR) เรียบร้อย จะได้รับแจ้งเตือนเมื่อมีข้อสอบรอตรวจ'
      : '✅ ลงทะเบียนผู้บริหารเรียบร้อย จะได้รับรายงานผลแบบทดสอบพนักงานในวันที่พนักงานครบแต่ละด่าน'));
  }

  // Employee link code: 6 digits
  if (/^\d{6}$/.test(digits)) {
    const emp = await one('SELECT *, start_date::text AS sd FROM employees WHERE link_code=$1 AND active', [digits]);
    if (!emp) return reply(ev.replyToken, text('ไม่พบรหัสนี้ กรุณาตรวจสอบรหัสกับฝ่าย HR อีกครั้ง', MENU));
    if (emp.line_user_id && emp.line_user_id !== userId) {
      return reply(ev.replyToken, text('รหัสนี้ถูกผูกกับบัญชี LINE อื่นแล้ว กรุณาติดต่อฝ่าย HR'));
    }
    const other = await one('SELECT full_name FROM employees WHERE line_user_id=$1 AND id<>$2', [userId, emp.id]);
    if (other) return reply(ev.replyToken, text(`LINE นี้ผูกกับ ${other.full_name} อยู่แล้ว กรุณาติดต่อฝ่าย HR`));
    const prof = await getProfile(userId);
    await q('UPDATE employees SET line_user_id=$2, line_display_name=$3, updated_at=now() WHERE id=$1', [
      emp.id, userId, prof?.displayName || null,
    ]);
    const days = await one(`SELECT ((now() AT TIME ZONE 'Asia/Bangkok')::date - start_date) d FROM employees WHERE id=$1`, [emp.id]);
    await reply(ev.replyToken, text(
      `✅ ผูกบัญชีเรียบร้อย\nคุณ${emp.full_name} (${emp.emp_code})\nเริ่มงาน ${thDate(emp.sd)} · อายุงาน ${days.d} วัน\n\nระบบจะส่งแบบทดสอบมาที่ LINE นี้เมื่อครบกำหนด`,
      MENU
    ));
    // Send anything that was waiting for this employee to link LINE.
    const waiting = await q("SELECT id FROM assignments WHERE employee_id=$1 AND status='pending'", [emp.id]);
    for (const w of waiting) await sendAssignment(w.id);
    return;
  }

  const emp = await one('SELECT * FROM employees WHERE line_user_id=$1', [userId]);

  if (/แบบทดสอบ|ข้อสอบ|ลิงก์|ลิ้ง/.test(msg)) {
    if (!emp) return reply(ev.replyToken, text('ยังไม่ได้ผูกบัญชี กรุณาพิมพ์รหัสผูกบัญชี 6 หลักจากฝ่าย HR', MENU));
    const open = await q(
      `SELECT a.token, a.due_date::text due, a.status, x.title FROM assignments a JOIN exams x ON x.id=a.exam_id
        WHERE a.employee_id=$1 AND a.status IN ('pending','sent','in_progress') ORDER BY a.milestone_day`,
      [emp.id]
    );
    if (!open.length) return reply(ev.replyToken, text('ตอนนี้ไม่มีแบบทดสอบที่ค้างอยู่ 👍', MENU));
    return reply(ev.replyToken, text(
      'แบบทดสอบที่ต้องทำ:\n\n' + open.map((o) => `• ${o.title}\n  ทำภายใน ${thDate(o.due)}\n  ${examLink(o.token)}`).join('\n\n'),
      MENU
    ));
  }

  if (/ผล|คะแนน/.test(msg)) {
    if (!emp) return reply(ev.replyToken, text('ยังไม่ได้ผูกบัญชี กรุณาพิมพ์รหัสผูกบัญชี 6 หลักจากฝ่าย HR', MENU));
    const showScore = (await getSetting('notify_result', '0')) === '1';
    const done = await q(
      `SELECT a.*, x.title FROM assignments a JOIN exams x ON x.id=a.exam_id
        WHERE a.employee_id=$1 AND a.status IN ('submitted','graded') ORDER BY a.milestone_day`,
      [emp.id]
    );
    if (!done.length) return reply(ev.replyToken, text('ยังไม่มีแบบทดสอบที่ส่งแล้ว', MENU));
    return reply(ev.replyToken, text(
      'แบบทดสอบที่ส่งแล้ว:\n\n' + done.map((d) =>
        `• ${d.title}\n  ${d.status === 'graded'
          ? showScore ? `คะแนน ${fmtScore(d.total_score)}/${fmtScore(d.max_score)} · ${d.passed ? 'ผ่าน' : 'ไม่ผ่าน'}` : 'ตรวจเรียบร้อยแล้ว'
          : STATUS_TH[d.status]}`
      ).join('\n'),
      MENU
    ));
  }

  if (/ผูก|วิธี|ช่วย|help|เมนู/i.test(msg) || !emp) {
    return reply(ev.replyToken, text(
      emp
        ? `บัญชีนี้ผูกกับคุณ${emp.full_name} (${emp.emp_code}) แล้ว\nพิมพ์ "แบบทดสอบของฉัน" เพื่อดูลิงก์ข้อสอบที่ค้างอยู่`
        : 'วิธีผูกบัญชี: พิมพ์รหัส 6 หลักที่ได้รับจากฝ่าย HR ส่งมาในแชตนี้ได้เลย',
      MENU
    ));
  }
  return reply(ev.replyToken, text('เลือกเมนูด้านล่างได้เลยครับ/ค่ะ', MENU));
}
