import Link from 'next/link';
import { q, one } from '@/lib/db';
import { thDate, thDateTime, fmtScore, STATUS_TH, bkkToday } from '@/lib/util';
import { lineConfigured } from '@/lib/line';
import RunDaily from './RunDaily';
import { loadPlans, addDays, daysBetween, deptKey } from '@/lib/schedule';
import { addMonths } from '@/lib/workcal';
import { stageLabel, stageName, isPeriodic, monthsToDay } from '@/lib/stage';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const [stats, plans, recent, banks, lastCron, depts, staff] = await Promise.all([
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
    q(`SELECT x.id, x.title, x.milestone_day, x.department, x.count_mode, x.mode, x.draw_all, x.exam_date::text exam_on, x.mc_count, x.essay_count, x.active,
              count(qq.*) FILTER (WHERE qq.qtype IN ('mc','match','select') AND qq.active AND NOT (qq.qtype='mc' AND qq.correct_index IS NULL))::int mc,
              count(qq.*) FILTER (WHERE qq.qtype IN ('essay','draw') AND qq.active)::int es
         FROM exams x LEFT JOIN questions qq ON qq.exam_id=x.id GROUP BY x.id ORDER BY x.department NULLS FIRST, x.milestone_day`),
    one("SELECT created_at, ok, detail FROM notification_log WHERE kind='cron' ORDER BY created_at DESC LIMIT 1"),
    q('SELECT id, name, cycle FROM departments'),
    q("SELECT id, full_name, department, start_date::text sd FROM employees WHERE active"),
  ]);

  const { today } = plans;
  const upcoming = plans.rows
    .filter((r) => !r.a && r.plan.send >= today && r.plan.send <= addDays(today, 7))
    .sort((a, b) => (a.plan.send < b.plan.send ? -1 : a.plan.send > b.plan.send ? 1 : a.e.full_name.localeCompare(b.e.full_name)))
    .slice(0, 30)
    .map((r) => ({ full_name: r.e.full_name, emp_code: r.e.emp_code, line_user_id: r.e.line_user_id, milestone_day: r.x.milestone_day,
      unit: r.x.count_mode === 'work' ? 'วันทำงาน' : 'วัน', manual: r.x.auto_send === false, due_on: r.plan.send, report_on: r.plan.report, in_days: daysBetween(today, r.plan.send) }));
  const thinBanks = banks.filter((b) => b.active && b.draw_all === false && b.mc + b.es > 0 && (b.mc < b.mc_count || b.es < b.essay_count));

  // What HR must prepare in the next 30 days: banks still empty, 6-monthly rounds not created yet, departments not added.
  const soon = addDays(today, 30);
  const deptByKey = Object.fromEntries(depts.map((d) => [deptKey(d.name), d]));
  const todo = {};
  const add = (key, item, who, on) => {
    const t = (todo[key] ||= { ...item, people: [], first: on });
    t.people.push(who); if (on < t.first) t.first = on;
  };
  for (const r of plans.rows) {
    if (r.a || r.x.has_q !== false || r.x.auto_send === false || r.x.mode === 'hr') continue;
    if (r.plan.send > soon || addDays(r.plan.report, 3) < today) continue;
    const d = deptByKey[deptKey(r.x.department)];
    add(`x${r.x.id}`, { kind: 'empty', dept: r.x.department, deptId: d?.id, examId: r.x.id, stage: stageName(r.x.milestone_day) }, r.e.full_name, r.plan.send);
  }
  for (const e of staff) {
    const d = deptByKey[deptKey(e.department)];
    if (!d || d.cycle === 'quarter') continue;
    for (let n = 12; n <= 600; n += 6) {
      const send = addDays(addMonths(e.sd, n), -1);
      if (send < today) continue;
      if (send > soon) break;
      const day = monthsToDay(n);
      if (!banks.some((b) => b.department === d.name && b.milestone_day === day && b.active)) {
        add(`r${d.id}:${day}`, { kind: 'round', dept: d.name, deptId: d.id, stage: stageName(day) }, e.full_name, send);
      }
      break;
    }
  }
  // Quarterly departments: this quarter's and next quarter's rounds should exist and have an exam date.
  const nowQ = { y: Number(today.slice(0, 4)), q: Math.floor((Number(today.slice(5, 7)) - 1) / 3) + 1 };
  const nextQ = nowQ.q === 4 ? { y: nowQ.y + 1, q: 1 } : { y: nowQ.y, q: nowQ.q + 1 };
  for (const d of depts.filter((x) => x.cycle === 'quarter')) {
    for (const t of [nowQ, nextQ]) {
      const day = 100000 + t.y * 10 + t.q;
      const x = banks.find((b) => b.department === d.name && b.milestone_day === day && b.active);
      if (!x) add(`q${d.id}:${day}`, { kind: 'round', dept: d.name, deptId: d.id, stage: stageName(day) }, 'ยังไม่ได้เพิ่มไตรมาสนี้', `${t.y}-${String(t.q * 3 - 2).padStart(2, '0')}-01`);
      else if (!x.exam_on) add(`q${d.id}:${day}`, { kind: 'date', dept: d.name, deptId: d.id, examId: x.id, stage: stageName(day) }, 'ยังไม่ได้ตั้งวันสอบ', `${t.y}-${String(t.q * 3).padStart(2, '0')}-28`);
    }
  }
  const prep = Object.values(todo).sort((a, b) => (a.first < b.first ? -1 : 1));
  const noDept = {};
  for (const e of staff) if (!deptByKey[deptKey(e.department)]) { const n = e.department?.trim() || 'ไม่ได้กรอกแผนก'; noDept[n] = (noDept[n] || 0) + 1; }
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
      {Object.keys(noDept).length > 0 && (
        <div className="alert warn">
          พนักงานที่ยังไม่ได้รับข้อสอบ เพราะแผนกยังไม่มีในคลัง:{' '}
          {Object.entries(noDept).map(([n, c], i) => <span key={n}>{i > 0 && ' · '}<b>{n}</b> {c} คน</span>)}
          {' '}— <Link href="/admin/exams">เพิ่มแผนก</Link> หรือแก้ช่องแผนกในหน้า <Link href="/admin/employees">พนักงาน</Link>
        </div>
      )}
      {prep.length > 0 && (
        <div className="card prep">
          <h2>📝 ต้องเตรียมข้อสอบใน 30 วันนี้</h2>
          <div className="prep-list">
            {prep.map((t, i) => (
              <div key={i} className="prep-i">
                <div>
                  <b>{t.dept}</b> · {t.stage}
                  <div className="small muted">{t.kind === 'round' ? 'ยังไม่ได้สร้างรอบนี้' : t.kind === 'date' ? 'ยังไม่ได้ตั้งวันสอบ' : 'คลังยังไม่มีข้อสอบ'}{t.kind !== 'date' && <> · ต้องส่ง {thDate(t.first)}</>}{!t.people[0]?.startsWith('ยังไม่') && <> · {t.people.slice(0, 3).join(', ')}{t.people.length > 3 ? ` และอีก ${t.people.length - 3} คน` : ''}</>}</div>
                </div>
                <Link className="btn sm" href={t.kind === 'round' || !t.examId ? `/admin/exams/d/${t.deptId}` : `/admin/exams/${t.examId}`}>{t.kind === 'round' ? 'สร้างรอบ' : t.kind === 'date' ? 'ตั้งวันสอบ' : 'เพิ่มข้อสอบ'}</Link>
              </div>
            ))}
          </div>
        </div>
      )}
      {thinBanks.length > 0 && (
        <div className="alert warn">
          คลังข้อสอบยังมีไม่พอสำหรับการสุ่ม:{' '}
          {thinBanks.map((b, i) => (
            <span key={b.id}>{i > 0 && ', '}<Link href={`/admin/exams/${b.id}`}>{stageLabel(b.milestone_day)}{b.department ? ` (${b.department})` : ''}</Link> (ปรนัย {b.mc}/{b.mc_count}, อัตนัย {b.es}/{b.essay_count})</span>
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
        <h2>📚 คลังข้อสอบรายแผนก</h2>
        <div className="dept-grid">
          {depts.sort((a, b) => a.name.localeCompare(b.name, 'th')).map((d) => {
            const xs = banks.filter((b) => b.department === d.name && b.active);
            const ready = xs.filter((b) => b.mc + b.es > 0).length;
            return (
              <Link key={d.id} href={`/admin/exams/d/${d.id}`} className="dept-card mini">
                <div className="dept-name">{d.name}</div>
                <div className="dept-bar" aria-hidden="true"><span style={{ width: `${xs.length ? (ready / xs.length) * 100 : 0}%` }} /></div>
                <div className="dept-foot"><span>มีข้อสอบแล้ว <b>{ready}</b>/{xs.length} ด่าน</span></div>
              </Link>
            );
          })}
          {!depts.length && <div className="muted small">ยังไม่มีแผนก · <Link href="/admin/exams">เพิ่มแผนกในคลังข้อสอบ</Link></div>}
        </div>
        <p className="muted small" style={{ marginBottom: 0, marginTop: 12 }}>
          ทุกวัน 08:00 น. ระบบส่งแบบทดสอบก่อนครบแต่ละด่าน 1 วัน และส่งรายงานให้ HR ในวันที่ครบ · พนักงานประจำสอบเมื่อครบ 1 ปี แล้วทุก 6 เดือน · แบบทดสอบวันแรก HR กดส่งเองจากหน้าพนักงาน
          {lastCron && <> · รอบล่าสุด {thDateTime(lastCron.created_at)} {lastCron.ok ? '✓' : '⚠️'}</>}
        </p>
      </div>
    </>
  );
}
