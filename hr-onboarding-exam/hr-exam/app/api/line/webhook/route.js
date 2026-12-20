import { NextResponse } from 'next/server';
import { verifySignature, reply, text, getProfile } from '@/lib/line';
import { q, one, getSetting } from '@/lib/db';
import { sendAssignment } from '@/lib/exam';
import { examLink, thDate, fmtScore, STATUS_TH, appUrl } from '@/lib/util';
import { loadPlans } from '@/lib/schedule';
import { stageName } from '@/lib/stage';

export const maxDuration = 60;

const MENU = ['รายละเอียดการสอบ', 'กำหนดการสอบ', 'ผลการประเมิน'];
const NOT_LINKED = 'ยังไม่ได้ผูกบัญชี กรุณาพิมพ์รหัสผูกบัญชี 6 หลักที่ได้รับจากฝ่าย HR';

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

  // ---- the 6 buttons of the LINE OA menu ----
  if (msg === 'ประกาศจาก HR') {
    const a = (await getSetting('hr_announcement', '')).trim();
    return reply(ev.replyToken, text(a ? `📢 ประกาศจากฝ่าย HR\n\n${a}` : 'ตอนนี้ยังไม่มีประกาศจากฝ่าย HR', MENU));
  }
  if (msg === 'ติดต่อ HR') {
    const c = (await getSetting('hr_contact', '')).trim();
    return reply(ev.replyToken, text(`☎️ ติดต่อฝ่าย HR\n\n${c || 'พิมพ์คำถามทิ้งไว้ในแชตนี้ได้เลย ฝ่าย HR จะติดต่อกลับ'}`, MENU));
  }
  if (msg === 'คู่มือการสอบ') {
    return reply(ev.replyToken, text([
      '📖 คู่มือการสอบ',
      '',
      '1) ระบบส่งลิงก์แบบทดสอบมาทาง LINE นี้ 1 วันก่อนครบแต่ละด่าน (วันแรก HR ส่งให้ตอนปฐมนิเทศ)',
      '2) กดลิงก์ แล้วทำให้เสร็จภายในวันที่ได้รับ ทำบนมือถือได้เลย',
      '3) ต้องตอบทุกข้อ แต่ละคนได้ลำดับข้อไม่เหมือนกัน บางชุดมีจับเวลา เมื่อหมดเวลาระบบจะส่งให้อัตโนมัติ',
      '4) ถ้าเน็ตหลุด คำตอบที่ทำไว้ยังอยู่ เปิดลิงก์เดิมแล้วทำต่อได้',
      '5) ส่งหลังกำหนดยังส่งได้ แต่จะถูกบันทึกว่า "ส่งช้า"',
      '6) หลังส่ง เขียนความเห็นของตัวเองถึงฝ่าย HR ได้ในหน้าส่งแล้ว',
      '',
      `ดูแบบทดสอบทั้งหมดได้ที่ ${appUrl()} (ใช้รหัสพนักงาน + รหัส 6 หลัก)`,
    ].join('\n'), MENU));
  }
  if (msg === 'กำหนดการสอบ') {
    if (!emp) return reply(ev.replyToken, text(NOT_LINKED));
    const { rows, today } = await loadPlans({ employeeIds: [emp.id] });
    const DONE = ['submitted', 'graded'];
    const lines = rows
      .filter((r) => r.x.milestone_day < 100000 || r.plan.report >= today)
      .sort((a, b) => (a.plan.report < b.plan.report ? -1 : 1))
      .slice(0, 12)
      .map((r) => {
        const name = stageName(r.x.milestone_day);
        if (r.a && DONE.includes(r.a.status)) return `✅ ${name} · ส่งแล้ว`;
        const day = r.plan.send === r.plan.due ? thDate(r.plan.due) : `${thDate(r.plan.send)} – ${thDate(r.plan.due)}`;
        if (r.a && ['sent', 'in_progress', 'pending'].includes(r.a.status)) return `👉 ${name} · ทำได้แล้ว (ภายใน ${thDate(r.plan.due)})`;
        if (r.plan.due < today) return `• ${name} · เลยกำหนด ${thDate(r.plan.due)}`;
        return `• ${name} · ${r.x.milestone_day === 1 ? 'HR ส่งให้ตอนปฐมนิเทศ' : day}`;
      });
    return reply(ev.replyToken, text(
      lines.length ? `📅 กำหนดการสอบของคุณ${emp.full_name}\n\n${lines.join('\n')}` : 'ยังไม่มีกำหนดการสอบสำหรับคุณ',
      MENU
    ));
  }

  if (msg === 'รายละเอียดการสอบ' || /แบบทดสอบ|ข้อสอบ|ลิงก์|ลิ้ง/.test(msg)) {
    if (!emp) return reply(ev.replyToken, text(NOT_LINKED));
    const open = await q(
      `SELECT a.token, a.due_date::text due, a.status, x.title, x.time_limit_min, jsonb_array_length(COALESCE(a.layout,'[]'::jsonb)) n
         FROM assignments a JOIN exams x ON x.id=a.exam_id
        WHERE a.employee_id=$1 AND a.status IN ('pending','sent','in_progress') ORDER BY a.milestone_day`,
      [emp.id]
    );
    if (!open.length) return reply(ev.replyToken, text('ตอนนี้ไม่มีแบบทดสอบที่ต้องทำ 👍\nกด "กำหนดการสอบ" เพื่อดูด่านถัดไป', MENU));
    return reply(ev.replyToken, text(
      '📝 แบบทดสอบที่ต้องทำ\n\n' + open.map((o) => [
        `• ${o.title}`,
        o.n ? `  ${o.n} ข้อ (ตอบทุกข้อ)` : null,
        o.time_limit_min ? `  เวลา ${o.time_limit_min} นาที` : '  ไม่จับเวลา',
        `  ทำภายใน ${thDate(o.due)}`,
        `  ${examLink(o.token)}`,
      ].filter(Boolean).join('\n')).join('\n\n'),
      MENU
    ));
  }

  if (/ผล|คะแนน/.test(msg)) {
    if (!emp) return reply(ev.replyToken, text(NOT_LINKED));
    const showScore = (await getSetting('notify_result', '0')) === '1';
    const done = await q(
      `SELECT a.*, x.title FROM assignments a JOIN exams x ON x.id=a.exam_id
        WHERE a.employee_id=$1 AND a.status IN ('submitted','graded') ORDER BY a.milestone_day`,
      [emp.id]
    );
    if (!done.length) return reply(ev.replyToken, text('ยังไม่มีแบบทดสอบที่ส่งแล้ว', MENU));
    return reply(ev.replyToken, text(
      '📊 ผลการประเมิน\n\n' + done.map((d) =>
        `• ${d.title}\n  ${d.status === 'graded'
          ? showScore ? `คะแนน ${fmtScore(d.total_score)}/${fmtScore(d.max_score)} · ${d.passed ? 'ผ่าน' : 'ไม่ผ่าน'}` : 'ตรวจเรียบร้อยแล้ว'
          : STATUS_TH[d.status]}`
      ).join('\n') + (showScore ? '' : '\n\nฝ่าย HR จะแจ้งผลการประเมินให้ทราบ'),
      MENU
    ));
  }

  if (/ผูก|วิธี|ช่วย|help|เมนู/i.test(msg) || !emp) {
    return reply(ev.replyToken, text(
      emp
        ? `บัญชีนี้ผูกกับคุณ${emp.full_name} (${emp.emp_code}) แล้ว\nกดเมนูด้านล่างเพื่อดูกำหนดการและแบบทดสอบที่ต้องทำ`
        : 'วิธีผูกบัญชี: พิมพ์รหัส 6 หลักที่ได้รับจากฝ่าย HR ส่งมาในแชตนี้ได้เลย',
      MENU
    ));
  }
  // A phone number or other digits: explain that linking uses the 6-digit code from HR.
  if (/^\+?\d{7,12}$/.test(digits)) {
    return reply(ev.replyToken, text(emp
      ? `บัญชีนี้ผูกกับคุณ${emp.full_name} แล้ว ไม่ต้องส่งเบอร์โทร\nกดเมนูด้านล่างเพื่อดูแบบทดสอบ หรือกด "ติดต่อ HR" ถ้ามีคำถาม`
      : 'ระบบไม่ได้ใช้เบอร์โทรในการผูกบัญชี\nกรุณาพิมพ์ "รหัสผูกบัญชี 6 หลัก" ที่ได้รับจากฝ่าย HR', MENU));
  }
  return reply(ev.replyToken, text('ใช้เมนูด้านล่างเพื่อดูกำหนดการ แบบทดสอบ และผลการประเมินได้เลย\nถ้ามีคำถามกด "ติดต่อ HR"', MENU));
}
