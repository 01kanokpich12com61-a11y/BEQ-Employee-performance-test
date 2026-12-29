import Link from 'next/link';
import { q } from '@/lib/db';
import { thDateTime, fmtScore } from '@/lib/util';
import { getAdmin } from '@/lib/auth';
import { GRADERS_OF_X } from '@/lib/graders';

export const dynamic = 'force-dynamic';

export default async function GradingPage() {
  const me = await getAdmin();
  const mine = me?.role === 'grader';
  // A grader sees only papers assigned to them; everyone else sees all, with who grades each.
  const only = mine ? `AND $1::int = ANY(${GRADERS_OF_X})` : '';
  const args = mine ? [me.id] : [];
  const [queue, done, users, checking, keyWait] = await Promise.all([
    q(`SELECT a.*, e.full_name, e.emp_code, e.department, x.title, (a.set_signature <> 'hr' AND (a.submitted_at AT TIME ZONE 'Asia/Bangkok')::date > a.due_date) AS late,
              (SELECT count(*)::int FROM answers an WHERE an.assignment_id=a.id AND an.essay_text IS NOT NULL AND an.score IS NULL) todo,
              ${GRADERS_OF_X} graders
         FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
        WHERE a.status='submitted' AND NOT a.hr_pending AND NOT a.essays_ok ${only} ORDER BY a.submitted_at`, args),
    q(`SELECT a.*, e.full_name, e.emp_code, x.title FROM assignments a
         JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
        WHERE a.status='graded' AND a.essay_max > 0 ${only} ORDER BY a.graded_at DESC LIMIT 20`, args),
    q('SELECT id, display_name FROM admin_users'),
    // scores a grader gave that wait for HR to confirm
    q(`SELECT a.*, e.full_name, e.emp_code, e.department, x.title FROM assignments a
         JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
        WHERE a.status='submitted' AND a.hr_pending ${only} ORDER BY a.scored_at NULLS LAST`, args),
    // written part finished (or none), but some choices still wait for HR to set the answer key
    q(`SELECT a.*, e.full_name, e.emp_code, e.department, x.title, x.id exam_id,
              (SELECT count(*)::int FROM answers an WHERE an.assignment_id=a.id AND an.essay_text IS NULL AND an.score IS NULL) nkey
         FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
        WHERE a.status='submitted' AND a.key_pending AND a.essays_ok ${only} ORDER BY a.submitted_at`, args),
  ]);
  const nameOf = Object.fromEntries(users.map((u) => [u.id, u.display_name]));
  const who = (ids) => (ids?.length ? ids.map((i) => nameOf[i]).filter(Boolean).join(', ') : 'HR');
  return (
    <>
      <div className="topbar"><h1>{mine ? 'ข้อสอบที่ต้องตรวจ' : 'ตรวจข้อสอบอัตนัย'}</h1><span className="muted small">รอตรวจ {queue.length} ชุด</span></div>
      {mine && <div className="alert info">สวัสดีคุณ{me.name} · รายการนี้เป็นข้อเขียนของแผนกหรือชุดข้อสอบที่มอบหมายให้คุณตรวจ</div>}
      {checking.length > 0 && (
        <div className="card">
          <h2>{mine ? 'ส่งให้ HR แล้ว · รอ HR ยืนยันคะแนน' : `รอ HR ยืนยันคะแนน (${checking.length})`}</h2>
          {!mine && <p className="small muted" style={{ marginTop: -6 }}>ผู้ตรวจให้คะแนนแล้ว คะแนนจะยังไม่นับและไม่เข้ารายงานจนกว่า HR กดยืนยัน</p>}
          <div className="tw"><table className="t resp">
            <thead><tr><th>พนักงาน</th><th>ชุด</th><th>คะแนน</th><th>ผู้ตรวจ</th><th></th></tr></thead>
            <tbody>{checking.map((a) => (
              <tr key={a.id}>
                <td className="cell-main">{a.full_name}<div className="muted small" style={{ fontWeight: 400 }}>{a.emp_code} · {a.department || '-'}</div></td>
                <td data-label="ชุด" className="small">{a.title}</td>
                <td data-label="คะแนน" className="nowrap">{fmtScore((Number(a.mc_score) || 0) + (Number(a.essay_score) || 0))}/{fmtScore(a.max_score)}</td>
                <td data-label="ผู้ตรวจ" className="small">{a.graded_by}{a.scored_at && <div className="muted">{thDateTime(a.scored_at)}</div>}</td>
                <td><Link className={`btn sm ${mine ? 'ghost' : ''}`} href={`/admin/grading/${a.id}`}>{mine ? 'ดู / แก้' : 'ตรวจทาน'}</Link></td>
              </tr>))}
            </tbody></table></div>
        </div>
      )}
      {keyWait.length > 0 && (
        <div className="card">
          <h2>รอเฉลย ({keyWait.length})</h2>
          <p className="small muted" style={{ marginTop: -6 }}>ข้อเขียนตรวจเสร็จแล้ว (หรือไม่มีข้อเขียน) แต่ยังมีข้อตัวเลือกที่ไม่มีเฉลย คะแนนจะสรุปทันทีที่ HR เลือกเฉลยในชุดข้อสอบ</p>
          <div className="tw"><table className="t resp">
            <thead><tr><th>พนักงาน</th><th>ชุด</th><th>รอเฉลย</th><th></th></tr></thead>
            <tbody>{keyWait.map((a) => (
              <tr key={a.id}>
                <td className="cell-main">{a.full_name}<div className="muted small" style={{ fontWeight: 400 }}>{a.emp_code} · {a.department || '-'}</div></td>
                <td data-label="ชุด" className="small">{a.title}</td>
                <td data-label="รอเฉลย"><span className="pill warn">{a.nkey} ข้อ</span></td>
                <td>{!mine && <Link className="btn sm" href={`/admin/exams/${a.exam_id}`}>ใส่เฉลย</Link>}</td>
              </tr>))}
            </tbody></table></div>
        </div>
      )}
      <div className="card">
        {(checking.length > 0 || keyWait.length > 0) && <h2>รอตรวจ</h2>}
        {queue.length === 0 ? <div className="empty">ไม่มีข้อสอบรอตรวจ</div> : (
          <div className="tw"><table className="t resp">
            <thead><tr><th>พนักงาน</th><th>ส่งเมื่อ</th><th>ชุด</th><th>ปรนัย (ตรวจแล้ว)</th><th>อัตนัยรอตรวจ</th>{!mine && <th>ผู้ตรวจ</th>}<th></th></tr></thead>
            <tbody>{queue.map((a) => (
              <tr key={a.id}>
                <td className="cell-main">{a.full_name}<div className="muted small" style={{ fontWeight: 400 }}>{a.emp_code} · {a.department || '-'}</div></td>
                <td data-label="ส่งเมื่อ" className="small nowrap">{thDateTime(a.submitted_at)}{a.late && <> <span className="pill warn">ส่งช้า</span></>}</td>
                <td data-label="ชุด" className="small">{a.title}</td>
                <td data-label="ปรนัย">{fmtScore(a.mc_score)}/{fmtScore(a.mc_max)}</td>
                <td data-label="อัตนัยรอตรวจ">{a.todo} ข้อ{a.hr_return_note && <div><span className="pill bad" title={a.hr_return_note}>HR ส่งกลับ</span></div>}</td>
                {!mine && <td data-label="ผู้ตรวจ" className="small">{who(a.graders)}</td>}
                <td><Link className="btn sm" href={`/admin/grading/${a.id}`}>ตรวจ</Link></td>
              </tr>))}
            </tbody></table></div>
        )}
      </div>
      {done.length > 0 && (
        <div className="card">
          <h2>ตรวจล่าสุด</h2>
          <div className="tw"><table className="t"><tbody>{done.map((a) => (
            <tr key={a.id}>
              <td className="nm">{a.full_name} <span className="muted small">{a.emp_code}</span></td>
              <td className="small">{a.title}</td>
              <td>{fmtScore(a.total_score)}/{fmtScore(a.max_score)} <span className={`pill ${a.passed ? 'ok' : 'bad'}`}>{a.passed ? 'ผ่าน' : 'ไม่ผ่าน'}</span></td>
              <td className="small muted">{a.graded_by} · {thDateTime(a.graded_at)}</td>
              <td><Link className="btn ghost sm" href={`/admin/grading/${a.id}`}>ดู/แก้คะแนน</Link></td>
            </tr>))}</tbody></table></div>
        </div>
      )}
    </>
  );
}
