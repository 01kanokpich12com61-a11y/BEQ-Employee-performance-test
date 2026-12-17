import { guard } from '@/lib/auth';
import { q } from '@/lib/db';
import { STATUS_TH } from '@/lib/util';

const esc = (v) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const n = (v) => (v === null || v === undefined ? '' : Number(v));

export async function GET(req) {
  const g = await guard(); if (g) return g;
  const type = new URL(req.url).searchParams.get('type');
  let header, rows;
  if (type === 'employees') {
    header = ['รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'ตำแหน่ง', 'เบอร์โทร', 'อีเมล', 'วันเริ่มงาน', 'อายุงาน(วัน)', 'ผูก LINE', 'รหัสผูก LINE', 'สถานะ'];
    const r = await q(`SELECT *, start_date::text sd, ((now() AT TIME ZONE 'Asia/Bangkok')::date - start_date) days FROM employees ORDER BY emp_code`);
    rows = r.map((e) => [e.emp_code, e.full_name, e.department, e.position, e.phone, e.email, e.sd, e.days, e.line_user_id ? 'ผูกแล้ว' : 'ยังไม่ผูก', e.link_code, e.active ? 'ใช้งาน' : 'ปิดใช้งาน']);
  } else {
    header = ['รหัสพนักงาน', 'ชื่อ-นามสกุล', 'แผนก', 'แบบทดสอบ', 'อายุงาน(วัน)', 'สถานะ', 'ส่งลิงก์', 'ส่งคำตอบ', 'คะแนนปรนัย', 'เต็มปรนัย', 'คะแนนอัตนัย', 'เต็มอัตนัย', 'รวม', 'เต็ม', 'ร้อยละ', 'ผล', 'ผู้ตรวจ', 'หมายเหตุ'];
    const r = await q(
      `SELECT a.*, e.emp_code, e.full_name, e.department, x.title FROM assignments a
         JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
        ORDER BY e.emp_code, a.milestone_day`
    );
    const ts = (d) => (d ? new Date(new Date(d).getTime() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') : '');
    rows = r.map((a) => [
      a.emp_code, a.full_name, a.department, a.title, a.milestone_day, STATUS_TH[a.status], ts(a.sent_at), ts(a.submitted_at),
      n(a.mc_score), n(a.mc_max), n(a.essay_score), n(a.essay_max), n(a.total_score), n(a.max_score),
      a.max_score > 0 && a.total_score !== null ? ((a.total_score / a.max_score) * 100).toFixed(1) : '',
      a.passed === null ? '' : a.passed ? 'ผ่าน' : 'ไม่ผ่าน', a.graded_by, a.grader_note,
    ]);
  }
  const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const name = type === 'employees' ? 'employees' : 'exam-results';
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
