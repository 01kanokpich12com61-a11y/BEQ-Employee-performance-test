import * as XLSX from 'xlsx';
import { q, setSetting } from '@/lib/db';
import { guardAdmin } from '@/lib/auth';
import { CRITERIA, COMMENT_ROLES } from '@/lib/evaluation';
import { bkkToday } from '@/lib/util';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Every record HR keeps, one sheet per kind, Thai headings, as an Excel file to keep each month.
// Left out on purpose: password hashes, login/link codes, LINE codes and the uploaded form's page images.
const d = (v) => (v ? new Date(v).toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 16) : '');
const day = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : '');
const n = (v) => (v === null || v === undefined || v === '' ? '' : Number(v));
const yes = (v) => (v ? 'ใช่' : 'ไม่');
const STATUS = { pending: 'ยังไม่ส่ง', sent: 'ส่งแล้ว รอทำ', started: 'กำลังทำ', submitted: 'ส่งคำตอบแล้ว รอตรวจ', graded: 'ตรวจแล้ว', expired: 'เลยกำหนด' };
const RESULT = { pass: 'ผ่าน', fail: 'ไม่ผ่าน', continue: 'ทดลองงานต่อ' };
const ROLE = { admin: 'ผู้ดูแลระบบ', hr: 'HR', coo: 'COO', ceo: 'CEO', grader: 'หัวหน้า / ผู้ตรวจ' };
const FORM = { 1: 'รวม 7–119 วัน', 2: 'รวม 30–119 วัน', 7: 'ระยะ 7 วัน', 30: 'ระยะ 30 วัน', 60: 'ระยะ 60 วัน', 90: 'ระยะ 90 วัน', 119: 'ระยะ 119 วัน' };

export async function GET() {
  const denied = await guardAdmin();
  if (denied) return denied;

  const [emps, depts, exams, questions, asg, answers, evals, docs, hols, users, logs, settings] = await Promise.all([
    q(`SELECT * FROM employees ORDER BY emp_code`),
    q(`SELECT d.*, (SELECT string_agg(u.display_name, ', ') FROM admin_users u WHERE u.id = ANY(d.graders)) grader_names FROM departments d ORDER BY name`),
    q(`SELECT x.*, (SELECT string_agg(u.display_name, ', ') FROM admin_users u WHERE u.id = ANY(x.graders)) grader_names FROM exams x ORDER BY department NULLS FIRST, milestone_day`),
    q(`SELECT qn.*, x.department, x.milestone_day, x.title exam_title FROM questions qn JOIN exams x ON x.id=qn.exam_id ORDER BY x.department NULLS FIRST, x.milestone_day, qn.id`),
    q(`SELECT a.*, e.emp_code, e.full_name, e.department, x.title exam_title
         FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id ORDER BY a.id`),
    q(`SELECT an.*, a.id aid, e.emp_code, e.full_name, a.milestone_day, qn.body, qn.qtype
         FROM answers an JOIN assignments a ON a.id=an.assignment_id JOIN employees e ON e.id=a.employee_id
         LEFT JOIN questions qn ON qn.id=an.question_id ORDER BY a.id, an.id`),
    q(`SELECT v.*, e.emp_code, e.full_name, e.department FROM evaluations v JOIN employees e ON e.id=v.employee_id ORDER BY e.emp_code, v.stage`),
    q(`SELECT o.*, e.emp_code, e.full_name FROM eval_docs o JOIN employees e ON e.id=o.employee_id ORDER BY o.yymm, o.seq`),
    q(`SELECT d::text d, name FROM holidays ORDER BY d`),
    q(`SELECT username, display_name, role, active, created_at, last_login_at, line_user_id IS NOT NULL line FROM admin_users ORDER BY id`),
    q(`SELECT l.*, e.emp_code, e.full_name FROM notification_log l LEFT JOIN employees e ON e.id=l.employee_id
        WHERE l.created_at > now() - interval '13 months' ORDER BY l.id DESC LIMIT 20000`),
    q(`SELECT key, value FROM settings WHERE key NOT LIKE '%code%' AND key NOT IN ('schema_v') ORDER BY key`),
  ]);

  const sheets = [
    ['พนักงาน', emps.map((e) => ({
      'รหัสพนักงาน': e.emp_code, 'ชื่อ-นามสกุล': e.full_name, 'ชื่อเล่น': e.nickname || '', 'แผนก': e.department || '', 'ตำแหน่ง': e.position || '',
      'วันเริ่มงาน': day(e.start_date), 'เบอร์โทร': e.phone || '', 'อีเมล': e.email || '', 'ผูก LINE แล้ว': yes(e.line_user_id),
      'ชื่อใน LINE': e.line_display_name || '', 'ยังทำงานอยู่': yes(e.active), 'เพิ่มเมื่อ': d(e.created_at),
    }))],
    ['แผนก', depts.map((x) => ({ 'แผนก': x.name, 'รอบหลังผ่านทดลองงาน': x.cycle === 'quarterly' ? 'ทุก 3 เดือน' : 'ทุก 6 เดือน', 'ผู้ตรวจข้อเขียน': x.grader_names || 'HR' }))],
    ['ชุดข้อสอบ', exams.map((x) => ({
      'แผนก': x.department || 'ทุกแผนก', 'ด่าน (วัน)': x.milestone_day, 'ชื่อชุด': x.title, 'ปรนัย (ข้อ)': x.mc_count, 'อัตนัย (ข้อ)': x.essay_count,
      'เกณฑ์ผ่าน (%)': x.pass_percent, 'ส่งก่อนครบ (วัน)': x.send_before_days, 'การนับวัน': { work: 'วันทำงาน', month: 'ครบเดือนถอย 1 วัน' }[x.count_mode] || 'ปฏิทิน',
      'ส่งอัตโนมัติ': yes(x.auto_send), 'เปิดใช้': yes(x.active), 'ผู้ตรวจชุดนี้': x.grader_names || 'ตามแผนก',
    }))],
    ['คำถาม', questions.map((x) => ({
      'แผนก': x.department || 'ทุกแผนก', 'ด่าน (วัน)': x.milestone_day, 'ชุดข้อสอบ': x.exam_title, 'ประเภท': x.qtype === 'mc' ? 'ปรนัย' : x.qtype === 'essay' ? 'อัตนัย' : x.qtype,
      'คำถาม': x.body, 'ตัวเลือก': Array.isArray(x.choices) ? x.choices.map((c, i) => `${'กขคงจฉ'[i] || i + 1}. ${typeof c === 'string' ? c : c?.text ?? ''}`).join('\n') : '',
      'เฉลย': Number.isInteger(x.correct_index) ? 'กขคงจฉ'[x.correct_index] || x.correct_index + 1 : '', 'คะแนน': n(x.points),
      'แนวคำตอบ/เกณฑ์ตรวจ': x.guideline || '', 'เปิดใช้': yes(x.active),
    }))],
    ['การสอบ', asg.map((a) => ({
      'เลขที่': a.id, 'รหัสพนักงาน': a.emp_code, 'ชื่อ-นามสกุล': a.full_name, 'แผนก': a.department || '', 'ด่าน (วัน)': a.milestone_day, 'ชุดข้อสอบ': a.exam_title,
      'สถานะ': STATUS[a.status] || a.status, 'กำหนดส่ง': day(a.due_date), 'ส่งทาง LINE': d(a.sent_at), 'เตือนแล้ว': d(a.reminder_sent_at),
      'ส่งคำตอบ': d(a.submitted_at), 'ตรวจเสร็จ': d(a.graded_at), 'ผู้ตรวจ': a.graded_by || '',
      'คะแนนปรนัย': n(a.mc_score), 'เต็มปรนัย': n(a.mc_max), 'คะแนนอัตนัย': n(a.essay_score), 'เต็มอัตนัย': n(a.essay_max),
      'คะแนนรวม': n(a.total_score), 'คะแนนเต็ม': n(a.max_score), 'ผล': a.passed === null ? '' : a.passed ? 'ผ่าน' : 'ไม่ผ่าน', 'หมายเหตุผู้ตรวจ': a.grader_note || '',
    }))],
    ['คำตอบ', answers.map((x) => ({
      'เลขที่การสอบ': x.aid, 'รหัสพนักงาน': x.emp_code, 'ชื่อ-นามสกุล': x.full_name, 'ด่าน (วัน)': x.milestone_day, 'คำถาม': x.body || '',
      'คำตอบ': x.essay_text ?? (Number.isInteger(x.choice_index) ? 'กขคงจฉ'[x.choice_index] || x.choice_index + 1 : x.answer_json ? JSON.stringify(x.answer_json) : ''),
      'ถูก/ผิด': x.is_correct === null ? '' : x.is_correct ? 'ถูก' : 'ผิด', 'คะแนน': n(x.score), 'คะแนนเต็ม': n(x.max_points), 'ความเห็นผู้ตรวจ': x.grader_comment || '',
    }))],
    ['แบบประเมิน', evals.map((v) => ({
      'รหัสพนักงาน': v.emp_code, 'ชื่อ-นามสกุล': v.full_name, 'แผนก': v.department || '', 'ระยะ (วัน)': v.stage,
      'ขาดงาน': n(v.absent), 'ลากิจ': n(v.personal), 'ลาป่วย': n(v.sick), 'อื่นๆ': n(v.other), 'ใบเตือน': n(v.warnings),
      ...Object.fromEntries(CRITERIA.map((c, i) => [`ข้อ ${i + 1} ${c}`, n(Array.isArray(v.ratings) ? v.ratings[i] : '')])),
      'ผลประเมิน': RESULT[v.result] || '',
      ...Object.fromEntries(COMMENT_ROLES.map(([k, label]) => [label, v.comments?.[k] || ''])),
      'แก้ไขล่าสุด': d(v.updated_at), 'แก้ไขโดย': v.updated_by || '',
    }))],
    ['เลขเอกสารแบบประเมิน', docs.map((o) => ({ 'เลขเอกสาร': `FM-HR-BEQ-${o.yymm}-${String(o.seq).padStart(3, '0')}`, 'แบบฟอร์ม': FORM[o.form] || o.form, 'รหัสพนักงาน': o.emp_code, 'ชื่อ-นามสกุล': o.full_name, 'ออกเลขเมื่อ': d(o.created_at) }))],
    ['วันหยุด', hols.map((h) => ({ 'วันที่': h.d, 'ชื่อวันหยุด': h.name || '' }))],
    ['ผู้ใช้หลังบ้าน', users.map((u) => ({ 'ชื่อผู้ใช้': u.username, 'ชื่อ': u.display_name, 'บทบาท': ROLE[u.role] || u.role, 'ใช้งานอยู่': yes(u.active), 'ผูก LINE': yes(u.line), 'สร้างเมื่อ': d(u.created_at), 'เข้าใช้ล่าสุด': d(u.last_login_at) }))],
    ['ประวัติการแจ้งเตือน', logs.map((l) => ({ 'เวลา': d(l.created_at), 'ประเภท': l.kind, 'สำเร็จ': yes(l.ok), 'รหัสพนักงาน': l.emp_code || '', 'ชื่อ-นามสกุล': l.full_name || '', 'รายละเอียด': l.detail || '' }))],
    ['การตั้งค่า', settings.map((s) => ({ 'ชื่อ': s.key, 'ค่า': s.value }))],
  ];

  const wb = XLSX.utils.book_new();
  const today = bkkToday();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['สำรองข้อมูลระบบแบบทดสอบพนักงาน BEQ'], ['วันที่ดาวน์โหลด', d(new Date())], [],
    ['แผ่นงาน', 'จำนวนรายการ'], ...sheets.map(([name, rows]) => [name, rows.length]), [],
    ['ไม่รวมรหัสผ่าน รหัสผูก LINE และภาพไฟล์แบบฟอร์มที่อัปโหลด'],
  ]), 'สรุป');
  for (const [name, rows] of sheets) {
    const ws = rows.length ? XLSX.utils.json_to_sheet(rows) : XLSX.utils.aoa_to_sheet([['ยังไม่มีข้อมูล']]);
    if (rows.length) ws['!cols'] = Object.keys(rows[0]).map((k) => ({ wch: Math.min(60, Math.max(10, k.length + 2, ...rows.slice(0, 200).map((r) => String(r[k] ?? '').split('\n')[0].length + 1))) }));
    ws['!autofilter'] = rows.length ? { ref: ws['!ref'] } : undefined;
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  }
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });
  await setSetting('backup_at', new Date().toISOString());
  const file = `BEQ-HR-สำรองข้อมูล-${today}.xlsx`;
  return new Response(buf, {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="BEQ-HR-backup-${today}.xlsx"; filename*=UTF-8''${encodeURIComponent(file)}`,
      'Cache-Control': 'no-store',
    },
  });
}
