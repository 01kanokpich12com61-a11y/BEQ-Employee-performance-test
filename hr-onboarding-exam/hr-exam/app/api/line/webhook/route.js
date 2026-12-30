import { NextResponse } from 'next/server';
import { verifySignature, reply, text, getProfile, examCard } from '@/lib/line';
import { card, para, sep, item, fact, step, C } from '@/lib/lineCards';
import { q, one, getSetting } from '@/lib/db';
import { waitingCards, examMessage, markSent } from '@/lib/exam';
import { examLink, thDate, fmtScore, STATUS_TH, appUrl } from '@/lib/util';
import { loadPlans } from '@/lib/schedule';
import { stageName } from '@/lib/stage';

export const maxDuration = 60;

const MENU = ['รายละเอียดการสอบ', 'กำหนดการสอบ', 'ผลการประเมิน'];
const NOT_LINKED = 'ยังไม่ได้ผูกบัญชี กรุณาพิมพ์รหัสผูกบัญชี 6 หลักที่ได้รับจากฝ่าย HR';

const WELCOME = `สวัสดีค่ะ 🙏
ยินดีต้อนรับสู่ BEQ HR Assessment 📋
ระบบประเมินบุคลากรโดยฝ่ายบุคคล (HR)

📲 ช่องทางสื่อสารสำหรับแจ้งข้อมูลข่าวสาร และการประเมินบุคลากรของบริษัท ได้แก่
- การทดสอบและประเมินผลการทดลองงาน
- การทดสอบและประเมินผลประจำไตรมาส
- การแจ้งกำหนดการและรายละเอียดการทดสอบ
- การแจ้งผลการประเมินรายบุคคล

⚠️ โปรดตรวจสอบข้อความแจ้งเตือนอย่างสม่ำเสมอ เพื่อไม่พลาดกำหนดการ และข้อมูลสำคัญ

🔒 หมายเหตุ: ผลการประเมินรายบุคคลถือเป็นข้อมูลภายในบริษัท โปรดเก็บรักษาเป็นความลับ

ติดต่อ HR โทร: 095-3675798 📞
ขอบคุณค่ะ 🙇‍♀️`;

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
    // first message anyone sees after adding the account, then how to link (or a welcome back)
    return reply(ev.replyToken, [
      text(WELCOME),
      text(
        emp
          ? `ยินดีต้อนรับกลับคุณ${emp.full_name} 🙏 ระบบจะแจ้งแบบทดสอบให้ทาง LINE นี้`
          : 'กรุณาพิมพ์ "รหัสผูกบัญชี 6 หลัก" ที่ได้รับจากฝ่าย HR เพื่อเชื่อม LINE กับข้อมูลพนักงาน แล้วระบบจะส่งแบบทดสอบให้อัตโนมัติตามอายุงาน',
        MENU
      ),
    ]);
  }
  if (ev.type !== 'message' || ev.message?.type !== 'text') return;
  // Menu buttons are matched loosely (spaces and letter case ignored), so a hand-made rich menu still works.
  const norm = (t) => t.replace(/\s+/g, '').toLowerCase();
  const BUTTONS = ['กำหนดการสอบ', 'รายละเอียดการสอบ', 'ผลการประเมิน', 'คู่มือการสอบ', 'ประกาศจาก HR', 'ติดต่อ HR'];
  const raw = ev.message.text.trim();
  const msg = BUTTONS.find((b) => norm(b) === norm(raw)) || raw;
  const digits = msg.replace(/[\s-]/g, '');

  // ---- 8-digit back-office codes, read forgivingly ----
  // Accepts "HR 12345678", "hr:1234 5678", Thai digits, invisible characters from copy-paste, or the
  // 8 digits alone; and a code typed after the wrong word still lands where it belongs:
  //   HR code (Settings) → HR recipient · executive code (Settings) → executive · ผู้ตรวจ code (บัญชีของฉัน) → that account.
  const clean = msg.normalize('NFC').replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/[๐-๙]/g, (d) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d)));
  const m8 = clean.match(/^\s*(hr|h\.r\.|exec|ผู้บริหาร|ผู้ตรวจ|เอชอาร์)?\s*[:：\-–]?\s*((?:\d[\s\-.]*){8})\s*$/i);
  const code8 = m8 ? m8[2].replace(/\D/g, '') : null;
  if (code8 && code8.length === 8) {
    const word = (m8[1] || '').toLowerCase().replace(/\./g, '');
    const [hrCode, execCode, acct] = await Promise.all([
      getSetting('hr_link_code'),
      getSetting('exec_link_code'),
      one('SELECT id, display_name FROM admin_users WHERE line_code=$1 AND active', [code8]),
    ]);
    const asRecipient = async (role) => {
      const prof = await getProfile(userId);
      await q(
        `INSERT INTO hr_recipients(line_user_id, display_name, role) VALUES ($1,$2,$3)
         ON CONFLICT (line_user_id) DO UPDATE SET display_name=EXCLUDED.display_name, role=EXCLUDED.role`,
        [userId, prof?.displayName || null, role]
      );
      return reply(ev.replyToken, text(role === 'hr'
        ? '✅ ลงทะเบียน HR เรียบร้อย\nจะได้รับสรุปงานของ HR ทาง LINE นี้ (ข้อเขียนรอตรวจ คะแนนรอยืนยัน รายงานสำหรับนำเสนอผู้บริหาร)'
        : '✅ ลงทะเบียนผู้บริหารเรียบร้อย จะได้รับรายงานผลแบบทดสอบพนักงานเมื่อ HR กดส่งให้ผู้บริหาร'));
    };
    if (hrCode && code8 === hrCode) return asRecipient('hr');
    if (execCode && code8 === execCode) return asRecipient('exec');
    if (acct) {
      await q('UPDATE admin_users SET line_user_id=NULL WHERE line_user_id=$1 AND id<>$2', [userId, acct.id]);
      await q('UPDATE admin_users SET line_user_id=$2 WHERE id=$1', [acct.id, userId]);
      return reply(ev.replyToken, card({ kicker: 'ผูก LINE กับบัญชีหลังบ้านเรียบร้อย', title: /^(คุณ|หมอ|นพ|พญ|ดร)/.test(acct.display_name) ? acct.display_name : `คุณ${acct.display_name}`,
        body: [para('จะได้สรุปงานที่รอคุณ (ข้อเขียนรอตรวจ · แบบประเมินรอคุณเซ็น) วันละครั้งตอน 17:00 เฉพาะวันที่มีงาน')] }));
    }
    if (word || /^\s*\d/.test(clean)) {
      return reply(ev.replyToken, text(
        'รหัส 8 หลักนี้ไม่ตรงกับรหัสในระบบ\n\n' +
        '• HR: ดูรหัสที่หลังบ้าน เมนู "ตั้งค่า / LINE" แล้วพิมพ์ HR ตามด้วยรหัส\n' +
        '• ผู้ตรวจ / หัวหน้า / CEO / COO: ดูรหัสที่เมนู "บัญชีของฉัน"\n\n' +
        'ถ้าเพิ่งกด "สร้างรหัสใหม่" รหัสเดิมจะใช้ไม่ได้แล้ว ให้ใช้รหัสล่าสุด'
      ));
    }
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
    // Exams already waiting go inside this reply (replies are free), not as a separate push.
    const waiting = await waitingCards(emp.id);
    const r = await reply(ev.replyToken, [
      card({
        kicker: 'ผูกบัญชีเรียบร้อย', title: `คุณ${emp.full_name}`, sub: `${emp.emp_code} · เริ่มงาน ${thDate(emp.sd)} · อายุงาน ${days.d} วัน`,
        body: [para(waiting.length ? 'แบบทดสอบที่ต้องทำอยู่ด้านล่างนี้ ครั้งต่อไประบบจะส่งมาที่ LINE นี้เมื่อใกล้ครบแต่ละด่าน' : 'ระบบจะส่งแบบทดสอบมาที่ LINE นี้เมื่อใกล้ครบแต่ละด่าน ดูกำหนดการได้จากเมนูด้านล่าง')],
      }),
      ...(waiting.length ? [examMessage(waiting)] : []),
    ]);
    if (r.ok && waiting.length) await markSent(waiting.map((w) => w.id));
    return;
  }

  const emp = await one('SELECT * FROM employees WHERE line_user_id=$1', [userId]);

  // ---- the 6 buttons of the LINE OA menu (answered as BEQ-styled cards) ----
  if (msg === 'ประกาศจาก HR') {
    const a = (await getSetting('hr_announcement', '')).trim();
    return reply(ev.replyToken, card({
      kicker: 'ประกาศจาก HR', title: a ? 'ประกาศจากฝ่ายบุคคล' : 'ยังไม่มีประกาศ',
      body: a ? a.split(/\n+/).map((l) => para(l)) : [para('ตอนนี้ยังไม่มีประกาศจากฝ่าย HR เมื่อมีประกาศใหม่จะแสดงที่นี่', { color: C.muted })],
    }));
  }
  if (msg === 'ติดต่อ HR') {
    const c = (await getSetting('hr_contact', '')).trim();
    const phone = (c.match(/(?:\+66|0)[\d\s-]{8,12}\d/) || [])[0];
    const lines = c ? c.split(/\n+/).filter(Boolean) : ['พิมพ์คำถามทิ้งไว้ในแชตนี้ได้เลย ฝ่าย HR จะติดต่อกลับ'];
    return reply(ev.replyToken, card({
      kicker: 'ติดต่อ HR', title: 'ฝ่ายบุคคล',
      body: lines.map((l, i) => para(l, i === 0 && c ? { weight: 'bold', size: 'md' } : {})),
      buttons: phone ? [{ label: `โทร ${phone.replace(/\s/g, '')}`.slice(0, 20), uri: `tel:${phone.replace(/[\s-]/g, '')}` }] : [],
    }));
  }
  if (msg === 'คู่มือการสอบ') {
    return reply(ev.replyToken, card({
      kicker: 'คู่มือการสอบ', title: 'ทำแบบทดสอบอย่างไร',
      body: [
        step(1, 'ระบบส่งลิงก์มาทาง LINE นี้ 1 วันก่อนครบแต่ละด่าน (วันแรก HR ส่งให้ตอนปฐมนิเทศ)'),
        step(2, 'กดลิงก์แล้วทำให้เสร็จภายในวันที่ได้รับ ทำบนมือถือได้เลย'),
        step(3, 'ตอบให้ครบทุกข้อ บางชุดจับเวลา หมดเวลาระบบส่งให้อัตโนมัติ'),
        step(4, 'ถ้าเน็ตหลุด คำตอบยังอยู่ เปิดลิงก์เดิมทำต่อได้'),
        step(5, 'ส่งหลังกำหนดได้ แต่จะถูกบันทึกว่า "ส่งช้า"'),
        step(6, 'หลังส่ง เขียนความเห็นถึงฝ่าย HR ได้ในหน้าส่งแล้ว'),
      ],
      buttons: [{ label: 'เปิดหน้าแบบทดสอบ', uri: appUrl() }, { label: 'ดูกำหนดการสอบ', text: 'กำหนดการสอบ' }],
    }));
  }
  if (msg === 'กำหนดการสอบ') {
    if (!emp) return reply(ev.replyToken, text(NOT_LINKED));
    const { rows, today } = await loadPlans({ employeeIds: [emp.id] });
    const apptTime = (await getSetting('appt_time', '16:00')) || '16:00';
    const DONE = ['submitted', 'graded'];
    const items = rows
      .filter((r) => r.x.milestone_day < 100000 || r.plan.report >= today)
      .sort((a, b) => (a.plan.report < b.plan.report ? -1 : 1))
      .slice(0, 12)
      .map((r) => {
        const name = stageName(r.x.milestone_day).replace(/^แบบทดสอบ/, '').replace(/^ด่าน /, '').trim() || stageName(r.x.milestone_day);
        // 30/60/90 days: also show the appraisal appointment while it is still ahead.
        if (r.plan.appt && r.plan.appt >= today && (!r.a || ['submitted', 'graded'].includes(r.a.status)) && r.plan.due < today)
          return item({ mark: '📅', markColor: C.green, name, detail: `นัดประเมิน ${thDate(r.plan.appt)} ${apptTime} น.`, detailColor: C.green, highlight: true });
        if (r.a && DONE.includes(r.a.status)) return item({ mark: '✓', markColor: C.green, name, detail: 'ส่งแล้ว', detailColor: C.green });
        if (r.a && ['sent', 'in_progress', 'pending'].includes(r.a.status))
          return item({ mark: '▶', markColor: C.amber, name, detail: `ทำภายใน ${thDate(r.plan.due)}`, detailColor: C.amber, highlight: true });
        if (r.plan.due < today) return item({ mark: '!', markColor: C.red, name, detail: `เลยกำหนด ${thDate(r.plan.due)}`, detailColor: C.red });
        return item({ name, detail: r.x.milestone_day === 1 ? 'HR ส่งให้ตอนปฐมนิเทศ' : thDate(r.plan.send) });
      });
    return reply(ev.replyToken, card({
      kicker: 'กำหนดการสอบ', title: `คุณ${emp.full_name}`, sub: 'วันที่ในรายการคือวันที่จะได้รับแบบทดสอบ',
      body: items.length ? items : [para('ยังไม่มีกำหนดการสอบสำหรับคุณ', { color: C.muted })],
      buttons: [{ label: 'แบบทดสอบที่ต้องทำ', text: 'รายละเอียดการสอบ' }],
    }));
  }

  if (msg === 'รายละเอียดการสอบ' || /แบบทดสอบ|ข้อสอบ|ลิงก์|ลิ้ง/.test(msg)) {
    if (!emp) return reply(ev.replyToken, text(NOT_LINKED));
    const open = await q(
      `SELECT a.token, a.due_date::text due, a.status, a.milestone_day, x.title, x.time_limit_min, jsonb_array_length(COALESCE(a.layout,'[]'::jsonb)) n
         FROM assignments a JOIN exams x ON x.id=a.exam_id
        WHERE a.employee_id=$1 AND a.status IN ('pending','sent','in_progress') ORDER BY a.milestone_day`,
      [emp.id]
    );
    if (!open.length) {
      return reply(ev.replyToken, card({
        kicker: 'รายละเอียดการสอบ', title: 'ไม่มีแบบทดสอบค้าง',
        body: [para('ตอนนี้ยังไม่มีแบบทดสอบที่ต้องทำ เมื่อใกล้ครบด่านถัดไป ระบบจะส่งมาที่ LINE นี้', { color: C.muted })],
        buttons: [{ label: 'ดูกำหนดการสอบ', text: 'กำหนดการสอบ' }],
      }));
    }
    const bubbles = open.slice(0, 10).map((o) => examCard({
      name: emp.full_name, title: o.title, milestone: o.milestone_day, qCount: o.n || '-', dueDate: o.due,
      url: examLink(o.token), timeLimit: o.time_limit_min,
    }).contents);
    return reply(ev.replyToken, {
      type: 'flex', altText: `แบบทดสอบที่ต้องทำ ${open.length} ชุด`,
      contents: bubbles.length === 1 ? bubbles[0] : { type: 'carousel', contents: bubbles },
    });
  }

  if (/ผล|คะแนน/.test(msg)) {
    if (!emp) return reply(ev.replyToken, text(NOT_LINKED));
    const showScore = (await getSetting('notify_result', '0')) === '1';
    const done = await q(
      `SELECT a.*, x.title FROM assignments a JOIN exams x ON x.id=a.exam_id
        WHERE a.employee_id=$1 AND a.status IN ('submitted','graded') ORDER BY a.milestone_day`,
      [emp.id]
    );
    const items = done.map((d) => {
      const name = stageName(d.milestone_day).replace(/^แบบทดสอบ/, '').replace(/^ด่าน /, '').trim() || d.title;
      if (d.status !== 'graded') return item({ mark: '•', markColor: C.amber, name, detail: 'รอดำเนินการตรวจสอบ', detailColor: C.amber });
      if (showScore) return item({ mark: '✓', markColor: C.green, name, detail: `${fmtScore(d.total_score)}/${fmtScore(d.max_score)} · ${d.passed ? 'ผ่าน' : 'ไม่ผ่าน'}`, detailColor: d.passed ? C.green : C.red });
      return item({ mark: '✓', markColor: C.green, name, detail: 'ตรวจเรียบร้อย', detailColor: C.green });
    });
    return reply(ev.replyToken, card({
      kicker: 'ผลการประเมิน', title: `คุณ${emp.full_name}`,
      body: items.length
        ? [...items, sep(), para(showScore ? 'คะแนนรวมทุกส่วนของแต่ละด่าน' : 'ฝ่าย HR จะแจ้งผลการประเมินให้ทราบ', { color: C.muted, size: 'xs' })]
        : [para('ยังไม่มีแบบทดสอบที่ส่งแล้ว', { color: C.muted })],
    }));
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
