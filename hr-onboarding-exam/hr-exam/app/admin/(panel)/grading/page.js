import Link from 'next/link';
import { q } from '@/lib/db';
import { thDateTime, fmtScore } from '@/lib/util';

export const dynamic = 'force-dynamic';

export default async function GradingPage() {
  const [queue, done] = await Promise.all([
    q(`SELECT a.*, e.full_name, e.emp_code, e.department, x.title, (a.set_signature <> 'hr' AND (a.submitted_at AT TIME ZONE 'Asia/Bangkok')::date > a.due_date) AS late,
              (SELECT count(*)::int FROM answers an WHERE an.assignment_id=a.id AND an.essay_text IS NOT NULL AND an.score IS NULL) todo
         FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
        WHERE a.status='submitted' ORDER BY a.submitted_at`),
    q(`SELECT a.*, e.full_name, e.emp_code, x.title FROM assignments a
         JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
        WHERE a.status='graded' AND a.essay_max > 0 ORDER BY a.graded_at DESC LIMIT 20`),
  ]);
  return (
    <>
      <div className="topbar"><h1>ตรวจข้อสอบอัตนัย</h1><span className="muted small">รอตรวจ {queue.length} ชุด</span></div>
      <div className="card">
        {queue.length === 0 ? <div className="empty">🎉 ไม่มีข้อสอบรอตรวจ</div> : (
          <div className="tw"><table className="t resp">
            <thead><tr><th>พนักงาน</th><th>ส่งเมื่อ</th><th>ชุด</th><th>ปรนัย (ตรวจแล้ว)</th><th>อัตนัยรอตรวจ</th><th></th></tr></thead>
            <tbody>{queue.map((a) => (
              <tr key={a.id}>
                <td className="cell-main">{a.full_name}<div className="muted small" style={{ fontWeight: 400 }}>{a.emp_code} · {a.department || '-'}</div></td>
                <td data-label="ส่งเมื่อ" className="small nowrap">{thDateTime(a.submitted_at)}{a.late && <> <span className="pill warn">ส่งช้า</span></>}</td>
                <td data-label="ชุด" className="small">{a.title}</td>
                <td data-label="ปรนัย">{fmtScore(a.mc_score)}/{fmtScore(a.mc_max)}</td>
                <td data-label="อัตนัยรอตรวจ">{a.todo} ข้อ</td>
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
              <td>{a.full_name} <span className="muted small">{a.emp_code}</span></td>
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
