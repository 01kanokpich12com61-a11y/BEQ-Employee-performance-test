import { GRADERS_OF_X } from '@/lib/graders';
import { requireFull } from '@/lib/auth';
import MoreMenu from '@/components/MoreMenu';
import Link from 'next/link';
import { q } from '@/lib/db';
import { thDate, thDateTime, fmtScore, STATUS_TH, examLink, bkkToday, awayText } from '@/lib/util';
import { ActionButton, CopyButton } from '@/components/ui';
import { stageLabel, stageName, isPeriodic } from '@/lib/stage';

export const dynamic = 'force-dynamic';

const FILTERS = [
  ['open', 'ยังไม่ส่งคำตอบ'], ['pending', 'ส่ง LINE ไม่สำเร็จ'], ['overdue', 'เลยกำหนด'],
  ['submitted', 'รอตรวจ'], ['graded', 'ตรวจแล้ว'], ['failed', 'ไม่ผ่าน'], ['all', 'ทั้งหมด'],
];

export default async function AssignmentsPage({ searchParams }) {
  await requireFull();
  const sp = await searchParams;
  const f = FILTERS.some(([k]) => k === sp.f) ? sp.f : 'open';
  const m = /^\d+$/.test(sp.m || '') ? Number(sp.m) : null;
  const s = (sp.s || '').trim();
  const where = [];
  const params = [];
  if (f === 'open') where.push("a.status IN ('pending','sent','in_progress')");
  if (f === 'pending') where.push("a.status='pending'");
  if (f === 'overdue') where.push("a.status IN ('pending','sent','in_progress') AND a.due_date < (now() AT TIME ZONE 'Asia/Bangkok')::date");
  if (f === 'submitted') where.push("a.status='submitted'");
  if (f === 'graded') where.push("a.status='graded'");
  if (f === 'failed') where.push("a.status='graded' AND a.passed = false");
  if (m) { params.push(m); where.push(`a.milestone_day=$${params.length}`); }
  if (s) { params.push(`%${s}%`); where.push(`(e.full_name ILIKE $${params.length} OR e.emp_code ILIKE $${params.length} OR e.department ILIKE $${params.length})`); }
  const rows = await q(
    `SELECT a.*, a.due_date::text due, (a.set_signature <> 'hr' AND (a.submitted_at AT TIME ZONE 'Asia/Bangkok')::date > a.due_date) AS late, e.full_name, e.emp_code, e.department, e.line_user_id IS NOT NULL linked, x.title,
            (SELECT string_agg(u.display_name, ', ' ORDER BY u.display_name) FROM admin_users u WHERE u.active AND u.id = ANY(${GRADERS_OF_X})) grader_names
       FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY a.created_at DESC LIMIT 300`,
    params
  );
  const milestones = await q('SELECT DISTINCT milestone_day FROM exams ORDER BY milestone_day');
  const today = bkkToday();
  const qs = (o) => '?' + new URLSearchParams(Object.fromEntries(Object.entries({ f, m: m || '', s, ...o }).filter(([, v]) => v))).toString();

  return (
    <>
      <div className="topbar">
        <h1>การส่งแบบทดสอบ</h1>
        <div className="spacer" />
        <a className="btn ghost" href="/api/admin/export?type=results">ส่งออกผลสอบ (CSV)</a>
      </div>
      <div className="card">
        <div className="tabs">
          {FILTERS.map(([k, l]) => <Link key={k} href={qs({ f: k })} className={f === k ? 'on' : ''}>{l}</Link>)}
        </div>
        <form className="row" style={{ marginBottom: 12 }}>
          <input type="hidden" name="f" value={f} />
          <select name="m" defaultValue={m || ''} className="inline">
            <option value="">ทุกช่วงอายุงาน</option>
            {milestones.map((x) => <option key={x.milestone_day} value={x.milestone_day}>{stageLabel(x.milestone_day)}</option>)}
          </select>
          <input type="search" name="s" defaultValue={s} placeholder="ค้นหาชื่อ / รหัส / แผนก" style={{ maxWidth: 260 }} />
          <button className="btn ghost">กรอง</button>
          <span className="muted small">{rows.length} รายการ{rows.length === 300 && ' (แสดง 300 รายการล่าสุด)'}</span>
        </form>
        <div className="tw">
          <table className="t resp">
            <thead><tr><th>พนักงาน</th><th>ชุด</th><th>สถานะ</th><th>ส่งลิงก์ / กำหนด</th><th>คะแนน</th><th></th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} className="empty">ไม่มีรายการ</td></tr>}
              {rows.map((a) => {
                const open = ['pending', 'sent', 'in_progress'].includes(a.status);
                const overdue = open && a.due && a.due < today;
                return (
                  <tr key={a.id}>
                    <td className="cell-main">{a.full_name}<div className="muted small" style={{ fontWeight: 400 }}>{a.emp_code} · {a.department || '-'}</div></td>
                    <td data-label="ชุด" className="nowrap">{stageLabel(a.milestone_day)}</td>
                    <td data-label="สถานะ">
                      {a.attempt > 1 && <span className="pill info" style={{ marginRight: 4 }}>สอบซ่อมครั้งที่ {a.attempt - 1}</span>}<span className={`pill ${a.status}`}>{a.status === 'submitted' ? (a.hr_pending ? 'รอ HR ยืนยันคะแนน' : a.essays_ok && a.key_pending ? 'รอเฉลย' : `รอ ${a.grader_names || 'HR'} ตรวจ`) : STATUS_TH[a.status]}</span>
                      {overdue && <> <span className="pill bad">เลยกำหนด</span></>}
                      {a.late && <> <span className="pill warn">ส่งช้า</span></>}
                      {a.notify_error && a.status === 'pending' && <div className="small" style={{ color: 'var(--bad)', maxWidth: 220 }}>{a.notify_error}</div>}
                    </td>
                    <td data-label="ส่ง / กำหนด" className="small nowrap">
                      {a.sent_at ? thDateTime(a.sent_at) : <span className="muted">ยังไม่ส่ง</span>}
                      <div className="muted">กำหนด {thDate(a.due)}</div>
                      {a.reminder_sent_at && <div className="muted">เตือนแล้ว {thDate(new Date(a.reminder_sent_at).toISOString())}</div>}
                    </td>
                    <td data-label="คะแนน" className="nowrap">
                      {a.status === 'graded' ? <>{fmtScore(a.total_score)}/{fmtScore(a.max_score)} <span className={`pill ${a.passed ? 'ok' : 'bad'}`}>{a.passed ? 'ผ่าน' : 'ไม่ผ่าน'}</span></>
                        : a.status === 'submitted' ? <span className="small">ปรนัย {fmtScore(a.mc_score)}/{fmtScore(a.mc_max)}</span> : '-'}
                      {a.away_count > 0 && <div className="small" style={{ color: 'var(--bad)' }} title="ออกจากหน้าข้อสอบระหว่างทำ">⚠ ออกจากหน้า {awayText(a.away_count, a.away_ms)}</div>}
                    </td>
                    <td className="nowrap">
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        {open && <ActionButton url={`/api/admin/assignments/${a.id}`} data={{ action: a.sent_at ? 'remind' : 'send' }} done={a.sent_at ? 'ส่งข้อความเตือนแล้ว' : 'ส่ง LINE แล้ว'}>{a.sent_at ? 'เตือนทาง LINE' : 'ส่ง LINE'}</ActionButton>}
                        {['submitted', 'graded'].includes(a.status) && <Link className="btn ghost sm" href={`/admin/grading/${a.id}`}>{a.status === 'submitted' ? 'ตรวจ' : 'ดูคำตอบ'}</Link>}
                        {open && (
                          <MoreMenu>
                            <CopyButton text={examLink(a.token)} />
                            <ActionButton url={`/api/admin/assignments/${a.id}`} data={{ action: 'cancel' }} confirm="ยกเลิกแบบทดสอบนี้? ลิงก์เดิมจะใช้ไม่ได้" className="btn ghost sm danger">ยกเลิกแบบทดสอบ</ActionButton>
                          </MoreMenu>
                        )}
                        {a.status === 'graded' && a.passed === false && <ActionButton url={`/api/admin/assignments/${a.id}`} data={{ action: 'retake' }} confirm={`ส่งสอบซ่อมให้ ${a.full_name}?\n\nใช้ข้อสอบชุดเดิม สลับลำดับใหม่ ส่งลิงก์ทาง LINE ทันที\nคะแนนครั้งที่ ${a.attempt || 1} (${fmtScore(a.total_score)}/${fmtScore(a.max_score)}) ยังเก็บไว้ดูได้ แต่ผลที่ใช้คือครั้งล่าสุด`} done="ส่งสอบซ่อมแล้ว" className="btn sm">🔁 ส่งสอบซ่อม</ActionButton>}
                        {a.status === 'expired' && <ActionButton url={`/api/admin/assignments/${a.id}`} data={{ action: 'reopen' }} confirm="เปิดให้ทำใหม่? ระบบจะสร้างลิงก์ใหม่ (ชุดข้อสอบเดิม)">เปิดใหม่</ActionButton>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
