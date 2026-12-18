import Link from 'next/link';
import { q, one } from '@/lib/db';
import { thDate, thDateTime, fmtScore, STATUS_TH, bkkToday } from '@/lib/util';
import { lineConfigured } from '@/lib/line';
import RunDaily from './RunDaily';
import { loadPlans, addDays, daysBetween } from '@/lib/schedule';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const [stats, plans, recent, banks, lastCron] = await Promise.all([
    one(`SELECT
        (SELECT count(*)::int FROM employees WHERE active) employees,
        (SELECT count(*)::int FROM employees WHERE active AND line_user_id IS NULL) unlinked,
        (SELECT count(*)::int FROM assignments WHERE status IN ('pending','sent','in_progress')) open,
        (SELECT count(*)::int FROM assignments WHERE status='pending') unsent,
        (SELECT count(*)::int FROM assignments WHERE status='submitted') to_grade,
        (SELECT count(*)::int FROM assignments WHERE status IN ('sent','in_progress') AND due_date < (now() AT TIME ZONE 'Asia/Bangkok')::date) overdue,
        (SELECT count(*)::int FROM assignments WHERE status='graded' AND graded_at > now() - interval '30 days') graded30,
        (SELECT count(*)::int FROM assignments WHERE status='graded' AND passed AND graded_at > now() - interval '30 days') passed30`),
    loadPlans(),
    q(`SELECT a.id, a.status, a.total_score, a.max_score, a.mc_score, a.mc_max, a.passed, a.submitted_at,
              e.full_name, e.emp_code, x.title
         FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
        WHERE a.submitted_at IS NOT NULL ORDER BY a.submitted_at DESC LIMIT 10`),
    q(`SELECT x.id, x.title, x.milestone_day, x.department, x.count_mode, x.mc_count, x.essay_count, x.active,
              count(qq.*) FILTER (WHERE qq.qtype='mc' AND qq.active)::int mc,
              count(qq.*) FILTER (WHERE qq.qtype='essay' AND qq.active)::int es
         FROM exams x LEFT JOIN questions qq ON qq.exam_id=x.id GROUP BY x.id ORDER BY x.department NULLS FIRST, x.milestone_day`),
    one("SELECT created_at, ok, detail FROM notification_log WHERE kind='cron' ORDER BY created_at DESC LIMIT 1"),
  ]);

  const { today } = plans;
  const upcoming = plans.rows
    .filter((r) => !r.a && r.plan.send >= today && r.plan.send <= addDays(today, 7))
    .sort((a, b) => (a.plan.send < b.plan.send ? -1 : a.plan.send > b.plan.send ? 1 : a.e.full_name.localeCompare(b.e.full_name)))
    .slice(0, 30)
    .map((r) => ({ full_name: r.e.full_name, emp_code: r.e.emp_code, line_user_id: r.e.line_user_id, milestone_day: r.x.milestone_day,
      unit: r.x.count_mode === 'work' ? 'วันทำงาน' : 'วัน', manual: r.x.auto_send === false, due_on: r.plan.send, report_on: r.plan.report, in_days: daysBetween(today, r.plan.send) }));
  const thinBanks = banks.filter((b) => b.active && (b.mc < b.mc_count || b.es < b.essay_count) && !(b.department && b.mc + b.es === 0));
  const passRate = stats.graded30 ? Math.round((stats.passed30 / stats.graded30) * 100) : null;

  return (
    <>
      <div className="topbar">
        <h1>ภาพรวม</h1>
        <span className="muted small">วันนี้ {thDate(bkkToday())}</span>
        <div className="spacer" />
        <RunDaily />
      </div>

      {!lineConfigured() && (
        <div className="alert warn">ยังไม่ได้เชื่อม LINE OA ระบบจะสร้างแบบทดสอบได้ แต่ยังส่งแจ้งเตือนไม่ได้ — ไปที่ <Link href="/admin/settings">ตั้งค่า / LINE</Link></div>
      )}
      {thinBanks.length > 0 && (
        <div className="alert warn">
          คลังข้อสอบยังมีไม่พอสำหรับการสุ่ม:{' '}
          {thinBanks.map((b, i) => (
            <span key={b.id}>{i > 0 && ', '}<Link href={`/admin/exams/${b.id}`}>{b.milestone_day === 1 ? 'วันแรก' : `${b.milestone_day} วัน`}{b.department ? ` (${b.department})` : ''}</Link> (ปรนัย {b.mc}/{b.mc_count}, อัตนัย {b.es}/{b.essay_count})</span>
          ))}
          <div className="small" style={{ marginTop: 4 }}>แนะนำให้คลังมีข้อสอบมากกว่าจำนวนที่สุ่มอย่างน้อย 3–5 เท่า เพื่อให้แต่ละคนได้ชุดไม่ซ้ำกัน</div>
        </div>
      )}

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="stat"><div className="n">{stats.employees}</div><div className="l">พนักงานที่ใช้งาน</div>
          {stats.unlinked > 0 && <div className="small" style={{ color: 'var(--warn)' }}>ยังไม่ผูก LINE {stats.unlinked} คน</div>}</div>
        <div className="stat"><div className="n">{stats.open}</div><div className="l">แบบทดสอบที่ยังไม่ส่งคำตอบ</div>
          {stats.overdue > 0 && <div className="small" style={{ color: 'var(--bad)' }}>เลยกำหนด {stats.overdue} รายการ</div>}
          {stats.unsent > 0 && <div className="small" style={{ color: 'var(--warn)' }}>ส่ง LINE ไม่ได้ {stats.unsent} รายการ</div>}</div>
        <Link href="/admin/grading" className={`stat ${stats.to_grade ? 'hl' : ''}`} style={{ color: 'inherit', textDecoration: 'none' }}>
          <div className="n">{stats.to_grade}</div><div className="l">รอ HR ตรวจอัตนัย →</div></Link>
        <div className="stat"><div className="n">{passRate === null ? '-' : passRate + '%'}</div><div className="l">อัตราผ่าน (30 วันล่าสุด, {stats.graded30} คน)</div></div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>📅 จะส่งแบบทดสอบใน 7 วันข้างหน้า</h2>
          {upcoming.length === 0 ? <div className="empty">ไม่มี</div> : (
            <div className="tw"><table className="t"><thead><tr><th>พนักงาน</th><th>แบบทดสอบ</th><th>วันที่ส่ง</th><th>รายงาน</th></tr></thead><tbody>
              {upcoming.map((u, i) => (
                <tr key={i}>
                  <td>{u.full_name} <span className="muted small">{u.emp_code}</span>
                    {!u.line_user_id && <div><span className="pill warn">ยังไม่ผูก LINE</span></div>}</td>
                  <td>{u.manual ? <>วันแรก <span className="muted small">(HR กดส่งเอง)</span></> : <>{u.milestone_day} {u.unit}</>}</td>
                  <td className="nowrap">{thDate(u.due_on)}<div className="muted small">{u.in_days === 0 ? 'วันนี้' : `อีก ${u.in_days} วัน`}</div></td>
                  <td className="nowrap small">{thDate(u.report_on)}</td>
                </tr>))}
            </tbody></table></div>
          )}
        </div>
        <div className="card">
          <h2>🕘 ส่งคำตอบล่าสุด</h2>
          {recent.length === 0 ? <div className="empty">ยังไม่มีผู้ส่งคำตอบ</div> : (
            <div className="tw"><table className="t"><thead><tr><th>พนักงาน</th><th>ชุด</th><th>คะแนน</th><th></th></tr></thead><tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td>{r.full_name}<div className="muted small">{thDateTime(r.submitted_at)}</div></td>
                  <td className="small">{r.title.split(':')[0]}</td>
                  <td className="nowrap">{r.status === 'graded' ? `${fmtScore(r.total_score)}/${fmtScore(r.max_score)}` : `ปรนัย ${fmtScore(r.mc_score)}/${fmtScore(r.mc_max)}`}</td>
                  <td>{r.status === 'graded'
                    ? <span className={`pill ${r.passed ? 'ok' : 'bad'}`}>{r.passed ? 'ผ่าน' : 'ไม่ผ่าน'}</span>
                    : <Link href={`/admin/grading/${r.id}`} className="pill submitted">{STATUS_TH[r.status]}</Link>}</td>
                </tr>))}
            </tbody></table></div>
          )}
        </div>
      </div>

      <div className="card">
        <h2>📚 คลังข้อสอบตามอายุงาน</h2>
        <div className="tw"><table className="t"><thead><tr><th>อายุงาน</th><th>ชุด</th><th className="right">ปรนัยในคลัง / สุ่ม</th><th className="right">อัตนัยในคลัง / สุ่ม</th><th></th></tr></thead><tbody>
          {banks.map((b) => (
            <tr key={b.id}>
              <td className="nowrap"><b>{b.milestone_day} {b.count_mode === 'work' ? 'วันทำงาน' : 'วัน'}</b></td>
              <td><Link href={`/admin/exams/${b.id}`}>{b.title}</Link>{b.department && b.mc + b.es === 0 && <span className="muted small"> · ยังว่าง ใช้ชุดกลาง</span>}</td>
              <td className="right" style={{ color: b.mc < b.mc_count ? 'var(--bad)' : undefined }}>{b.mc} / {b.mc_count}</td>
              <td className="right" style={{ color: b.es < b.essay_count ? 'var(--bad)' : undefined }}>{b.es} / {b.essay_count}</td>
              <td>{!b.active && <span className="pill">ปิดใช้งาน</span>}</td>
            </tr>))}
        </tbody></table></div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          ทุกวัน 08:00 น. ระบบส่งแบบทดสอบก่อนครบแต่ละด่าน 1 วัน และส่งรายงานให้ HR ในวันที่ครบ (นับรวมเสาร์–อาทิตย์และวันหยุด) แบบทดสอบวันแรก HR กดส่งเองจากหน้าพนักงาน
          {lastCron && <> · รอบล่าสุด {thDateTime(lastCron.created_at)} {lastCron.ok ? '✓' : '⚠️'}</>}
        </p>
      </div>
    </>
  );
}
