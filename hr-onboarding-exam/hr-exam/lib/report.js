import crypto from 'crypto';
import { q, one } from './db';
import { push, text, lineConfigured } from './line';
import { appUrl, bkkToday, thDate, fmtScore } from './util';

function secret() {
  return process.env.CRON_SECRET || process.env.ADMIN_PASSWORD || 'report';
}

/** Signed, read-only link so executives can open the report on their phone without an HR login. */
export function reportSig(date, milestone) {
  return crypto.createHmac('sha256', secret()).update(`report:${date}:${milestone}`).digest('base64url').slice(0, 22);
}
export function reportUrl(date, milestone) {
  return `${appUrl()}/r/${date}/${milestone}/${reportSig(date, milestone)}`;
}
export function checkSig(date, milestone, sig) {
  const want = reportSig(date, milestone);
  return typeof sig === 'string' && sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}

function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Everyone whose milestone `milestone` falls on `date`, with their result for that exam. */
export async function buildReport(date, milestone) {
  const exam = await one('SELECT id, title, pass_percent, milestone_day FROM exams WHERE milestone_day=$1', [milestone]);
  if (!exam) return null;
  const rows = await q(
    `SELECT e.id, e.emp_code, e.full_name, e.department, e.position, e.start_date::text start_date,
            a.id AS assignment_id, a.status, a.mc_score, a.mc_max, a.essay_score, a.essay_max, a.total_score, a.max_score,
            a.passed, a.grader_note, a.submitted_at, a.due_date::text due,
            ((a.submitted_at AT TIME ZONE 'Asia/Bangkok')::date > a.due_date) AS late
       FROM employees e
       LEFT JOIN assignments a ON a.employee_id=e.id AND a.exam_id=$2
      WHERE e.start_date = $1::date - $3::int
      ORDER BY e.department NULLS LAST, e.full_name`,
    [date, exam.id, milestone]
  );
  const people = rows.map((r) => {
    let state = 'missing';
    if (r.status === 'graded') state = r.passed ? 'passed' : 'failed';
    else if (r.status === 'submitted') state = 'grading';
    else if (r.status && r.status !== 'expired') state = 'not_submitted';
    const pct = r.max_score > 0 && r.total_score !== null ? Math.round((Number(r.total_score) / Number(r.max_score)) * 100) : null;
    return { ...r, state, pct };
  });
  const count = (s) => people.filter((p) => p.state === s).length;
  return {
    date, milestone, title: exam.title, passPercent: exam.pass_percent, people,
    totals: { all: people.length, passed: count('passed'), failed: count('failed'), grading: count('grading'), notSubmitted: count('not_submitted') + count('missing') },
  };
}

const STATE_TH = { passed: 'ผ่าน', failed: 'ไม่ผ่าน', grading: 'รอ HR ตรวจ', not_submitted: 'ไม่ได้ส่ง', missing: 'ไม่ได้รับแบบทดสอบ' };

export function reportText(rep) {
  const t = rep.totals;
  const lines = rep.people.map((p, i) => {
    const score = p.state === 'passed' || p.state === 'failed' ? ` ${fmtScore(p.total_score)}/${fmtScore(p.max_score)} (${p.pct}%)` : '';
    const mark = p.state === 'passed' ? '✅' : p.state === 'failed' ? '❌' : '⏳';
    return `${i + 1}. ${p.full_name}${p.department ? ` · ${p.department}` : ''}\n   ${mark} ${STATE_TH[p.state]}${score}${p.late ? ' · ส่งช้า' : ''}`;
  });
  return [
    `📊 รายงานผลแบบทดสอบพนักงาน ด่าน ${rep.milestone} วัน (ฝ่าย HR)`,
    `ประจำวันที่ ${thDate(rep.date)}`,
    `ทั้งหมด ${t.all} คน: ผ่าน ${t.passed} · ไม่ผ่าน ${t.failed}${t.grading ? ` · รอตรวจ ${t.grading}` : ''}${t.notSubmitted ? ` · ไม่ได้ส่ง ${t.notSubmitted}` : ''}`,
    '',
    ...lines,
    '',
    `ดูรายละเอียด: ${reportUrl(rep.date, rep.milestone)}`,
  ].join('\n');
}

/** Push one report to every registered executive. */
export async function sendReport(date, milestone, { force = false } = {}) {
  const prev = await one('SELECT sent_at FROM exec_reports WHERE report_date=$1 AND milestone_day=$2', [date, milestone]);
  if (prev?.sent_at && !force) return { skipped: true };
  const rep = await buildReport(date, milestone);
  if (!rep || rep.people.length === 0) return { empty: true };
  const execs = await q("SELECT line_user_id FROM hr_recipients WHERE role='exec'");
  let ok = 0;
  const errors = [];
  if (lineConfigured()) {
    const msg = text(reportText(rep));
    for (const x of execs) {
      const r = await push(x.line_user_id, msg);
      r.ok ? ok++ : errors.push(r.error);
    }
  } else if (execs.length) errors.push('ยังไม่ได้เชื่อม LINE OA');
  await q(
    `INSERT INTO exec_reports (report_date, milestone_day, sent_at, recipients, detail) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (report_date, milestone_day) DO UPDATE SET sent_at=EXCLUDED.sent_at, recipients=EXCLUDED.recipients, detail=EXCLUDED.detail`,
    [date, milestone, ok > 0 ? new Date() : null, ok, errors.length ? errors.join(' | ').slice(0, 900) : null]
  );
  await q("INSERT INTO notification_log(kind, ok, detail) VALUES ('exec_report', $1, $2)", [
    errors.length === 0 && ok > 0,
    `ด่าน ${milestone} วัน ${date}: ส่งถึงผู้บริหาร ${ok} คน${errors.length ? ' · ' + errors[0] : execs.length ? '' : ' · ยังไม่มีผู้บริหารลงทะเบียน'}`,
  ]);
  return { sent: ok, errors, people: rep.people.length };
}

/**
 * Milestone day, 08:00: HR owns the report to the CEO/COO, so the system hands HR the finished
 * report (summary + link). HR then presents it, or presses "ส่งให้ผู้บริหาร" in the admin to push it.
 */
export async function sendDueExecReports() {
  if (!lineConfigured()) return 0;
  const today = bkkToday();
  const exams = await q('SELECT milestone_day FROM exams WHERE active ORDER BY milestone_day');
  const hr = await q("SELECT line_user_id FROM hr_recipients WHERE role='hr'");
  let n = 0;
  for (const x of exams) {
    const already = await one("SELECT 1 FROM notification_log WHERE kind='hr_report' AND detail LIKE $1 LIMIT 1", [`${today} ด่าน ${x.milestone_day} %`]);
    if (already) continue;
    const rep = await buildReport(today, x.milestone_day);
    if (!rep || !rep.people.length) continue;
    const msg = text(`📋 รายงานสำหรับนำเสนอ CEO / COO วันนี้\n\n${reportText(rep)}\n\nส่งให้ผู้บริหารทาง LINE ได้ที่: ${appUrl()}/admin/reports`);
    for (const h of hr) await push(h.line_user_id, msg);
    await q("INSERT INTO notification_log(kind, ok, detail) VALUES ('hr_report', $1, $2)", [hr.length > 0, `${today} ด่าน ${x.milestone_day} วัน: ส่งรายงานให้ HR ${hr.length} คน`]);
    n++;
  }
  return n;
}

/** The day before a report: tell HR what still needs grading. Once per day. */
export async function warnHRBeforeReport() {
  if (!lineConfigured()) return 0;
  const tomorrow = addDays(bkkToday(), 1);
  const done = await one("SELECT 1 FROM notification_log WHERE kind='hr_prereport' AND detail LIKE $1 LIMIT 1", [`${tomorrow}%`]);
  if (done) return 0;
  const exams = await q('SELECT milestone_day FROM exams WHERE active ORDER BY milestone_day');
  const parts = [];
  for (const x of exams) {
    const rep = await buildReport(tomorrow, x.milestone_day);
    if (!rep || !rep.people.length) continue;
    const t = rep.totals;
    if (t.grading || t.notSubmitted) {
      parts.push(`ด่าน ${x.milestone_day} วัน (${t.all} คน): รอตรวจ ${t.grading} · ยังไม่ส่ง ${t.notSubmitted}`);
    }
  }
  if (!parts.length) return 0;
  const hr = await q("SELECT line_user_id FROM hr_recipients WHERE role='hr'");
  const msg = text(`⏰ พรุ่งนี้ (${thDate(tomorrow)}) ต้องรายงานผลให้ CEO / COO\n\n${parts.join('\n')}\n\nตรวจข้อเขียนได้ที่: ${appUrl()}/admin/grading`);
  for (const h of hr) await push(h.line_user_id, msg);
  await q("INSERT INTO notification_log(kind, ok, detail) VALUES ('hr_prereport', true, $1)", [`${tomorrow} ${parts.join(' / ')}`]);
  return hr.length;
}

/** Upcoming + recent report days for the admin page. */
export async function reportCalendar(daysBack = 14, daysAhead = 21) {
  return q(
    `WITH d AS (
       SELECT (e.start_date + x.milestone_day) AS rd, x.milestone_day, x.title, a.status
         FROM employees e CROSS JOIN exams x
         LEFT JOIN assignments a ON a.employee_id=e.id AND a.exam_id=x.id
        WHERE x.active
          AND (e.start_date + x.milestone_day) BETWEEN (now() AT TIME ZONE 'Asia/Bangkok')::date - $1::int AND (now() AT TIME ZONE 'Asia/Bangkok')::date + $2::int
     )
     SELECT d.rd::text AS report_date, d.milestone_day, d.title, count(*)::int AS people,
            count(*) FILTER (WHERE d.status='graded')::int AS graded,
            count(*) FILTER (WHERE d.status='submitted')::int AS grading,
            max(r.sent_at) AS sent_at
       FROM d LEFT JOIN exec_reports r ON r.report_date=d.rd AND r.milestone_day=d.milestone_day
      GROUP BY d.rd, d.milestone_day, d.title
      ORDER BY d.rd, d.milestone_day`,
    [daysBack, daysAhead]
  );
}
