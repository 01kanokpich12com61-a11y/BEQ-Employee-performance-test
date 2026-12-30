import Link from 'next/link';
import { q, one } from '@/lib/db';
import { thDate, thDateTime, fmtScore, STATUS_TH, bkkToday } from '@/lib/util';
import { lineConfigured } from '@/lib/line';
import RunDaily from './RunDaily';
import HideGuide from './HideGuide';
import { getAdmin, requireFull } from '@/lib/auth';
import { loadPlans, addDays, daysBetween, deptKey } from '@/lib/schedule';
import { addMonths } from '@/lib/workcal';
import { stageLabel, stageName, isPeriodic, monthsToDay } from '@/lib/stage';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  await requireFull();
  const [stats, plans, recent, banks, lastCron, depts, staff] = await Promise.all([
    one(`SELECT
        (SELECT count(*)::int FROM employees WHERE active) employees,
        (SELECT count(*)::int FROM employees WHERE active AND line_user_id IS NULL) unlinked,
        (SELECT count(*)::int FROM assignments WHERE status IN ('pending','sent','in_progress')) open,
        (SELECT count(*)::int FROM assignments WHERE status='pending') unsent,
        (SELECT count(*)::int FROM assignments WHERE status='submitted' AND NOT hr_pending AND NOT essays_ok) to_grade,
        (SELECT count(*)::int FROM assignments WHERE status='submitted' AND key_pending) key_wait,
        (SELECT count(*)::int FROM assignments WHERE status='submitted' AND hr_pending) hr_check,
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
    q("SELECT id, full_name, department, start_date::text sd FROM employees WHERE active AND NOT no_exam"),
  ]);
  const me = await getAdmin();
  const [setup, needEval] = await Promise.all([
    one(`SELECT
        (SELECT value FROM settings WHERE key='company_name') company,
        (SELECT value FROM settings WHERE key='setup_hidden') hidden,
        (SELECT value FROM settings WHERE key='backup_at') backup_at,
        (SELECT count(*)::int FROM admin_users WHERE active) users,
        (SELECT count(*)::int FROM hr_recipients WHERE role='hr') hr,
        (SELECT count(*)::int FROM hr_recipients WHERE role='exec') exec,
        (SELECT count(*)::int FROM eval_form WHERE jsonb_array_length(fields) > 0) form,
        (SELECT count(*)::int FROM holidays WHERE d >= (now() AT TIME ZONE 'Asia/Bangkok')::date) holidays,
        (SELECT min(q.exam_id) FROM questions q JOIN exams x ON x.id=q.exam_id
          WHERE q.active AND x.active AND q.qtype='mc' AND q.correct_index IS NULL) pending_exam,
        (SELECT count(*)::int FROM questions q JOIN exams x ON x.id=q.exam_id
          WHERE q.active AND x.active AND q.qtype='mc' AND q.correct_index IS NULL) pending`),
    // Probation evaluation forms still to fill: the employee has handed in that stage's exam but no result is recorded yet.
    q(`SELECT DISTINCT ON (a.employee_id, a.milestone_day) a.employee_id, a.milestone_day, e.full_name, a.submitted_at
         FROM assignments a JOIN employees e ON e.id=a.employee_id
         LEFT JOIN evaluations v ON v.employee_id=a.employee_id AND v.stage=a.milestone_day
        WHERE a.status IN ('submitted','graded') AND e.active AND a.milestone_day IN (7,30,60,90,119)
          AND (v.employee_id IS NULL OR v.result IS NULL)
        ORDER BY a.employee_id, a.milestone_day, a.submitted_at`),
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
  // ---- first-time setup checklist ----
  const examSets = banks.filter((b) => b.active && b.mode !== 'hr' && b.milestone_day < 100000);
  const readySets = examSets.filter((b) => b.mc + b.es > 0);
  const firstEmpty = examSets.find((b) => b.mc + b.es === 0);
  const emptyDept = firstEmpty && depts.find((d) => d.name === firstEmpty.department);
  const steps = [
    { done: !!setup.company?.trim(), t: 'ใส่ชื่อบริษัท', d: 'แสดงบนหน้าแรกและหัวแบบประเมิน', href: '/admin/settings', go: 'ตั้งค่า' },
    { done: lineConfigured(), t: 'เชื่อม LINE Official Account', d: 'ระบบใช้ส่งข้อสอบและเตือนพนักงานอัตโนมัติ', href: '/admin/settings', go: 'เชื่อม LINE' },
    { done: setup.hr > 0 && setup.exec > 0, t: 'เพิ่มผู้รับแจ้งเตือนทาง LINE', d: `HR ${setup.hr} คน · ผู้บริหาร ${setup.exec} คน (ให้แต่ละคนพิมพ์รหัสลงทะเบียนใน LINE OA)`, href: '/admin/settings', go: 'ดูรหัสลงทะเบียน' },
    { done: depts.length > 0, t: 'เพิ่มแผนก', d: depts.length ? `มีแล้ว ${depts.length} แผนก` : 'แต่ละแผนกมีคลังข้อสอบของตัวเอง', href: '/admin/exams', go: 'เพิ่มแผนก' },
    { done: examSets.length > 0 && readySets.length === examSets.length, t: 'ใส่ข้อสอบให้ครบทุกด่าน', d: examSets.length ? `พร้อมแล้ว ${readySets.length}/${examSets.length} ชุด` : 'เพิ่มแผนกก่อน', href: emptyDept ? `/admin/exams/d/${emptyDept.id}` : '/admin/exams', go: 'เพิ่มข้อสอบ' },
    { done: setup.pending === 0, t: 'กำหนดเฉลยข้อที่นำเข้า', d: setup.pending ? `ยังไม่มีเฉลย ${setup.pending} ข้อ (สอบได้แล้ว แต่คะแนนจะรอจนใส่เฉลย)` : 'ทุกข้อมีเฉลยแล้ว', href: setup.pending_exam ? `/admin/exams/${setup.pending_exam}` : '/admin/exams', go: 'ใส่เฉลย' },
    { done: stats.employees > 0, t: 'นำเข้ารายชื่อพนักงาน', d: stats.employees ? `มีแล้ว ${stats.employees} คน` : 'พิมพ์เพิ่มหรือนำเข้าจาก Excel / CSV', href: '/admin/employees', go: 'เพิ่มพนักงาน' },
    { done: stats.employees > 0 && stats.unlinked === 0, t: 'ให้พนักงานผูก LINE', d: stats.unlinked ? `ยังไม่ผูก ${stats.unlinked} คน · แจกรหัสผูก LINE ตอนปฐมนิเทศ` : 'ผูกครบทุกคนแล้ว', href: '/admin/employees', go: 'ดูรหัสผูก' },
    { done: setup.holidays > 0, t: 'ตรวจวันหยุดบริษัท', d: setup.holidays ? `มีวันหยุดข้างหน้า ${setup.holidays} วัน` : 'ยังไม่มีวันหยุดในปีนี้', href: '/admin/holidays', go: 'วันหยุด' },
    { done: setup.users > 0, t: 'สร้างบัญชีให้ HR, COO และ CEO', d: setup.users ? `มีบัญชีแล้ว ${setup.users} คน` : 'แต่ละคนเข้าด้วยชื่อผู้ใช้ของตัวเอง ระบบบันทึกได้ว่าใครตรวจอะไร', href: ['admin', 'hr', 'coo', 'ceo'].includes(me?.role) ? '/admin/users' : undefined, go: 'เพิ่มผู้ใช้' },
  ];
  const required = steps.filter((x) => !x.optional);
  const doneCount = required.filter((x) => x.done).length;
  const setupDone = doneCount === required.length;
  const showGuide = !setupDone && setup.hidden !== '1';

  // ---- today's HR tasks ----
  const day1 = plans.rows.filter((r) => !r.a && r.x.auto_send === false && r.plan.send <= today && addDays(r.plan.report, 3) >= today);
  const noLineSoon = upcoming.filter((u) => !u.line_user_id && !u.manual);
  const tasks = [
    stats.key_wait > 0 && { n: stats.key_wait, t: 'แบบทดสอบรอเฉลย', d: 'พนักงานสอบแล้ว แต่ยังมีข้อตัวเลือกที่ไม่มีเฉลย ใส่เฉลยแล้วระบบคิดคะแนนให้ทุกคนอัตโนมัติ', href: setup.pending_exam ? `/admin/exams/${setup.pending_exam}` : '/admin/exams', go: 'ใส่เฉลย', tone: 'hot' },
    stats.hr_check > 0 && { n: stats.hr_check, t: 'คะแนนข้อเขียนรอ HR ยืนยัน', d: 'ผู้ตรวจให้คะแนนแล้ว ตรวจทานแล้วกดยืนยัน หรือส่งกลับให้ผู้ตรวจ', href: '/admin/grading', go: 'ตรวจทาน', tone: 'hot' },
    stats.to_grade > 0 && { n: stats.to_grade, t: 'ข้อเขียนรอตรวจ', d: 'ตรวจแล้วระบบรวมคะแนนและส่งรายงานให้', href: '/admin/grading', go: 'ตรวจ', tone: 'hot' },
    needEval.length > 0 && { n: needEval.length, t: 'แบบประเมินทดลองงานที่ต้องกรอก', d: needEval.slice(0, 3).map((x) => `${x.full_name} (${x.milestone_day} วัน)`).join(', ') + (needEval.length > 3 ? ` และอีก ${needEval.length - 3}` : ''), href: `/admin/eval/${needEval[0].employee_id}?stage=${needEval[0].milestone_day}`, go: 'กรอก' },
    day1.length > 0 && { n: day1.length, t: 'แบบทดสอบวันแรกที่ต้องกดส่ง', d: day1.slice(0, 3).map((r) => r.e.full_name).join(', ') + ' · กดส่งจากหน้าพนักงาน', href: '/admin/employees', go: 'ส่ง' },
    stats.overdue > 0 && { n: stats.overdue, t: 'เลยกำหนดส่งแล้ว', d: 'พนักงานยังส่งได้ ระบบจะติดป้ายส่งช้า', href: '/admin/assignments?f=overdue', go: 'ดูรายชื่อ', tone: 'bad' },
    stats.unsent > 0 && { n: stats.unsent, t: 'ส่งทาง LINE ไม่สำเร็จ', d: 'ส่วนมากเพราะพนักงานยังไม่ผูก LINE คัดลอกลิงก์ส่งเองได้', href: '/admin/assignments?f=pending', go: 'ดู', tone: 'bad' },
    noLineSoon.length > 0 && { n: noLineSoon.length, t: 'ยังไม่ผูก LINE แต่มีข้อสอบใน 7 วัน', d: noLineSoon.slice(0, 3).map((u) => u.full_name).join(', '), href: '/admin/employees', go: 'ดูรหัสผูก' },
    prep.length > 0 && { n: prep.length, t: 'ชุดข้อสอบที่ต้องเตรียมใน 30 วัน', d: 'ด่านที่ใกล้ถึงแต่คลังยังว่าง หรือยังไม่ได้ตั้งวันสอบ', href: '#prep', go: 'ดู' },
    // monthly Excel backup (Neon's free plan keeps only a short restore window)
    (!setup.backup_at || new Date(setup.backup_at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 7) !== bkkToday().slice(0, 7)) &&
      { n: '↓', t: 'สำรองข้อมูลประจำเดือน', d: setup.backup_at ? `ครั้งล่าสุด ${thDate(new Date(setup.backup_at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }))} · ดาวน์โหลดไฟล์ Excel เก็บไว้เดือนละครั้ง` : 'ยังไม่เคยสำรอง · ดาวน์โหลดไฟล์ Excel เก็บไว้เดือนละครั้ง', href: '/admin/settings#backup', go: 'สำรองข้อมูล' },
    Object.keys(noDept).length > 0 && { n: Object.values(noDept).reduce((a, b) => a + b, 0), t: 'พนักงานที่แผนกยังไม่มีในคลัง', d: Object.keys(noDept).join(', ') + ' · จะยังไม่ได้รับข้อสอบ', href: '/admin/exams', go: 'เพิ่มแผนก', tone: 'bad' },
  ].filter(Boolean);

  const passRate = stats.graded30 ? Math.round((stats.passed30 / stats.graded30) * 100) : null;

  return (
    <>
      <div className="topbar">
        <h1>ภาพรวม</h1>
        <span className="muted small">วันนี้ {thDate(bkkToday())}</span>
        <div className="spacer" />
        <RunDaily />
      </div>


      <div className="card td">
        <div className="td-head">
          <h2>งานของ HR วันนี้</h2>
          {!setupDone && !showGuide && <HideGuide show />}
        </div>
        {tasks.length === 0 ? (
          <div className="td-clear">
            <span className="td-ok" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
            <div><b>ไม่มีงานค้าง</b><div className="muted small">ระบบส่งข้อสอบและเตือนพนักงานให้ตามรอบอยู่แล้ว</div></div>
          </div>
        ) : (
          <div className="td-list">
            {tasks.map((x, i) => (
              <Link key={i} href={x.href} className={`td-i ${x.tone || ''}`}>
                <span className="td-n">{x.n}</span>
                <span className="td-txt"><b>{x.t}</b><small>{x.d}</small></span>
                <span className="td-go">{x.go}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {showGuide && (() => {
        const next = steps.find((x) => !x.done && x.href);
        return (
          <details className="card sg sgc">
            <summary className="sgc-sum">
              <span className="sgc-ring" style={{ '--p': `${(doneCount / required.length) * 100}%` }} aria-hidden="true"><b>{doneCount}</b></span>
              <span className="sgc-txt"><b>เริ่มต้นใช้งาน · ทำแล้ว {doneCount} จาก {required.length}</b><small>{next ? `ขั้นต่อไป: ${next.t}` : 'ทำครบแล้ว'}</small></span>
              <span className="sgc-bar" aria-hidden="true"><i style={{ width: `${(doneCount / required.length) * 100}%` }} /></span>
              <span className="sgc-more">ดูรายการ</span>
            </summary>
            <ol className="sg-list">
              {[...steps.filter((x) => !x.done), ...steps.filter((x) => x.done)].map((x) => (
                <li key={x.t} className={x.done ? 'done' : ''}>
                  <span className="sg-mark" aria-hidden="true">{x.done ? <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : steps.indexOf(x) + 1}</span>
                  <div className="sg-txt"><b>{x.t}{x.optional && <em> ไม่บังคับ</em>}</b><small>{x.d}</small></div>
                  {!x.done && x.href && <Link className="btn sm" href={x.href}>{x.go}</Link>}
                </li>
              ))}
            </ol>
            <div className="sg-foot"><HideGuide /></div>
          </details>
        );
      })()}

      {prep.length > 0 && (
        <div className="card prep" id="prep">
          <h2>ต้องเตรียมข้อสอบใน 30 วันนี้</h2>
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
        <div className="stat"><span className="stat-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.3-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.6 3.5 5.2" /></svg></span><div className="n">{stats.employees}</div><div className="l">พนักงานที่ใช้งาน</div>
          {stats.unlinked > 0 && <div className="small" style={{ color: 'var(--warn)' }}>ยังไม่ผูก LINE {stats.unlinked} คน</div>}</div>
        <div className="stat"><span className="stat-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 3 3 10.5l7 2.5 2.5 7zM10 13l11-10" /></svg></span><div className="n">{stats.open}</div><div className="l">แบบทดสอบที่ยังไม่ส่งคำตอบ</div>
          {stats.overdue > 0 && <div className="small" style={{ color: 'var(--bad)' }}>เลยกำหนด {stats.overdue} รายการ</div>}
          {stats.unsent > 0 && <div className="small" style={{ color: 'var(--warn)' }}>ส่ง LINE ไม่ได้ {stats.unsent} รายการ</div>}</div>
        <Link href="/admin/grading" className={`stat ${stats.to_grade ? 'hl' : ''}`} style={{ color: 'inherit', textDecoration: 'none' }}><span className="stat-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11.5 11.5 14 16 9" /><rect x="3.5" y="3.5" width="17" height="17" rx="4" /></svg></span>
          <div className="n">{stats.to_grade}</div><div className="l stat-go">ข้อเขียนรอดำเนินการตรวจสอบ <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></div></Link>
        <div className="stat"><span className="stat-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg></span><div className={`n ${passRate === null ? 'n-empty' : ''}`}>{passRate === null ? 'ยังไม่มีผล' : passRate + '%'}</div><div className="l">อัตราผ่าน (30 วันล่าสุด, {stats.graded30} คน)</div></div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>จะส่งแบบทดสอบใน 7 วันข้างหน้า</h2>
          {upcoming.length === 0 ? <div className="empty">ไม่มี</div> : (
            <div className="tw"><table className="t resp"><thead><tr><th>พนักงาน</th><th>แบบทดสอบ</th><th>วันที่ส่ง</th><th>รายงาน</th></tr></thead><tbody>
              {upcoming.map((u, i) => (
                <tr key={i}>
                  <td className="cell-main">{u.full_name} <span className="muted small">{u.emp_code}</span>
                    {!u.line_user_id && <div><span className="pill warn">ยังไม่ผูก LINE</span></div>}</td>
                  <td data-label="แบบทดสอบ">{u.manual ? <>วันแรก <span className="muted small">(HR กดส่งเอง)</span></> : <>{u.milestone_day} {u.unit}</>}</td>
                  <td data-label="วันที่ส่ง" className="nowrap">{thDate(u.due_on)}<div className="muted small">{u.in_days === 0 ? 'วันนี้' : `อีก ${u.in_days} วัน`}</div></td>
                  <td data-label="รายงาน" className="nowrap small">{thDate(u.report_on)}</td>
                </tr>))}
            </tbody></table></div>
          )}
        </div>
        <div className="card">
          <h2>ส่งคำตอบล่าสุด</h2>
          {recent.length === 0 ? <div className="empty">ยังไม่มีผู้ส่งคำตอบ</div> : (
            <div className="tw"><table className="t resp"><thead><tr><th>พนักงาน</th><th>ชุด</th><th>คะแนน</th><th></th></tr></thead><tbody>
              {recent.map((r) => (
                <tr key={r.id}>
                  <td className="cell-main">{r.full_name}<div className="muted small">{thDateTime(r.submitted_at)}</div></td>
                  <td data-label="ชุด" className="small">{r.title.split(':')[0]}</td>
                  <td data-label="คะแนน" className="nowrap">{r.status === 'graded' ? `${fmtScore(r.total_score)}/${fmtScore(r.max_score)}` : `ปรนัย ${fmtScore(r.mc_score)}/${fmtScore(r.mc_max)}`}</td>
                  <td>{r.status === 'graded'
                    ? <span className={`pill ${r.passed ? 'ok' : 'bad'}`}>{r.passed ? 'ผ่าน' : 'ไม่ผ่าน'}</span>
                    : <Link href={`/admin/grading/${r.id}`} className="pill submitted">{STATUS_TH[r.status]}</Link>}</td>
                </tr>))}
            </tbody></table></div>
          )}
        </div>
      </div>

      <div className="card">
        <h2>คลังข้อสอบรายแผนก</h2>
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
          ทุกวัน 09:00 น. ระบบส่งแบบทดสอบก่อนครบแต่ละด่าน 1 วัน และส่งรายงานให้ HR ในวันที่ครบ · พนักงานประจำสอบเมื่อครบ 1 ปี แล้วทุก 6 เดือน · แบบทดสอบวันแรก HR กดส่งเองจากหน้าพนักงาน
          {lastCron && <> · รอบล่าสุด {thDateTime(lastCron.created_at)} {lastCron.ok ? '✓' : '⚠️'}</>}
        </p>
      </div>
    </>
  );
}
