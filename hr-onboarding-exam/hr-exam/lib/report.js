import crypto from 'crypto';
import { q, one, getSetting } from './db';
import { push, text, lineConfigured } from './line';
import { appUrl, bkkToday, thDate, fmtScore } from './util';
import { loadPlans, addDays as addD } from './schedule';
import { stageName } from './stage';
import { withTitle } from './util';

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

/** Everyone whose milestone `milestone` falls on `date`, with their result for that exam. */
export async function buildReport(date, milestone, plans = null) {
  milestone = Number(milestone);
  const P = plans || (await loadPlans({ activeOnly: false }));
  const mine = P.rows.filter((r) => r.x.milestone_day === milestone && r.plan.report === date);
  const exam = mine[0]?.x || (await one('SELECT id, title, pass_percent, milestone_day FROM exams WHERE milestone_day=$1 ORDER BY department NULLS FIRST LIMIT 1', [milestone]));
  if (!exam) return null;
  const ids = mine.map((r) => r.e.id);
  const sets = new Set(mine.map((r) => r.x.id));
  const rows = ids.length ? await q(
    `SELECT e.id, e.emp_code, e.name_title, e.full_name, e.department, e.position, e.start_date::text start_date,
            a.id AS assignment_id, a.status, a.mc_score, a.mc_max, a.essay_score, a.essay_max, a.total_score, a.max_score,
            a.passed, a.grader_note, a.submitted_at, a.due_date::text due,
            (a.set_signature <> 'hr' AND (a.submitted_at AT TIME ZONE 'Asia/Bangkok')::date > a.due_date) AS late
       FROM employees e
       LEFT JOIN LATERAL (SELECT * FROM assignments z WHERE z.employee_id=e.id AND z.milestone_day=$2 ORDER BY z.id DESC LIMIT 1) a ON true
      WHERE e.id = ANY($1::int[])
      ORDER BY e.department NULLS LAST, e.full_name`,
    [ids, milestone]
  ) : [];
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
    date, milestone, title: sets.size > 1 ? `${stageName(milestone)} (แยกตามแผนก)` : exam.title, passPercent: exam.pass_percent, people,
    totals: { all: people.length, passed: count('passed'), failed: count('failed'), grading: count('grading'), notSubmitted: count('not_submitted') + count('missing') },
  };
}

const STATE_TH = { passed: 'ผ่าน', failed: 'ไม่ผ่าน', grading: 'รอดำเนินการตรวจสอบ', not_submitted: 'ไม่ได้ส่ง', missing: 'ไม่ได้รับแบบทดสอบ' };

export function reportText(rep) {
  const t = rep.totals;
  const lines = rep.people.map((p, i) => {
    const score = p.state === 'passed' || p.state === 'failed' ? ` ${fmtScore(p.total_score)}/${fmtScore(p.max_score)} (${p.pct}%)` : '';
    const mark = p.state === 'passed' ? '✅' : p.state === 'failed' ? '❌' : '⏳';
    const note = p.grader_note ? `\n   📝 ${String(p.grader_note).slice(0, 200)}` : '';
    return `${i + 1}. ${withTitle(p)}${p.department ? ` · ${p.department}` : ''}\n   ${mark} ${STATE_TH[p.state]}${score}${p.late ? ' · ส่งช้า' : ''}${note}`;
  });
  return [
    `📊 รายงานผลแบบทดสอบพนักงาน ${stageName(rep.milestone)} (ฝ่าย HR)`,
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
 * Milestone day, 09:00: HR owns the report to the CEO/COO, so the system hands HR the finished
 * report (summary + link). HR then presents it, or presses "ส่งให้ผู้บริหาร" in the admin to push it.
 */
export async function sendDueExecReports() {
  if (!lineConfigured()) return 0;
  const today = bkkToday();
  const plans = await loadPlans({ activeOnly: false });
  const milestones = [...new Set(plans.exams.map((x) => x.milestone_day))];
  const hr = await q("SELECT line_user_id FROM hr_recipients WHERE role='hr'");
  const msgs = [];
  for (const m of milestones) {
    const x = { milestone_day: m };
    const already = await one("SELECT 1 FROM notification_log WHERE kind='hr_report' AND detail LIKE $1 LIMIT 1", [`${today} ด่าน ${x.milestone_day} %`]);
    if (already) continue;
    const rep = await buildReport(today, x.milestone_day, plans);
    if (!rep || !rep.people.length) continue;
    msgs.push({ m, msg: text(`📋 รายงานสำหรับนำเสนอ CEO / COO วันนี้\n\n${reportText(rep)}\n\nส่งให้ผู้บริหารทาง LINE ได้ที่: ${appUrl()}/admin/reports`) });
  }
  // All of today's reports go to each HR person in one push (up to 5 per push; LINE counts pushes, not messages inside).
  for (let i = 0; i < msgs.length; i += 5) {
    const chunk = msgs.slice(i, i + 5);
    for (const h of hr) await push(h.line_user_id, chunk.map((c) => c.msg));
  }
  for (const c of msgs) {
    await q("INSERT INTO notification_log(kind, ok, detail) VALUES ('hr_report', $1, $2)", [hr.length > 0, `${today} ด่าน ${c.m} วัน: ส่งรายงานให้ HR ${hr.length} คน`]);
  }
  return msgs.length;
}

/** The day before a report: tell HR what still needs grading. Once per report day. */
export async function warnHRBeforeReport() {
  if (!lineConfigured()) return 0;
  const plans = await loadPlans({ activeOnly: false });
  const { today } = plans;
  const target = addD(today, 1);
  const done = await one("SELECT 1 FROM notification_log WHERE kind='hr_prereport' AND detail LIKE $1 LIMIT 1", [`${target}%`]);
  if (done) return 0;
  const parts = [];
  for (const m of [...new Set(plans.exams.map((x) => x.milestone_day))]) {
    const x = { milestone_day: m };
    const rep = await buildReport(target, m, plans);
    if (!rep || !rep.people.length) continue;
    const t = rep.totals;
    if (t.grading || t.notSubmitted) {
      parts.push(`${stageName(x.milestone_day)} (${t.all} คน): รอตรวจ ${t.grading} · ยังไม่ส่ง ${t.notSubmitted}`);
    }
  }
  // One summary a day for HR: what tomorrow's report still needs, and everything waiting to be graded.
  const backlog = await one("SELECT count(*) FILTER (WHERE hr_pending OR NOT essays_ok)::int n, count(*) FILTER (WHERE hr_pending)::int hr, count(*) FILTER (WHERE key_pending)::int keyw FROM assignments WHERE status='submitted'");
  // Appraisal appointments tomorrow (30/60/90-day stages counted in whole months).
  const appts = plans.rows.filter((r) => r.plan.appt && r.plan.grade === today && r.e.active);
  const ev = await one(`SELECT count(*) FILTER (WHERE v.flow='hr')::int hr, count(*) FILTER (WHERE v.flow='coo')::int coo, count(*) FILTER (WHERE v.flow='ceo')::int ceo, count(*) FILTER (WHERE v.flow IN ('sup1','sup2'))::int sup,
      count(*) FILTER (WHERE v.flow IN ('self','ack','ack1','ack2'))::int emp
    FROM evaluations v JOIN employees e ON e.id=v.employee_id WHERE e.active AND v.flow IS NOT NULL AND v.flow <> 'done'`);
  if (!parts.length && !backlog.n && !backlog.keyw && !appts.length && !ev.hr) return 0;
  const hr = await q("SELECT line_user_id FROM hr_recipients WHERE role='hr'");
  const lines = ['🗂 สรุปงาน HR วันนี้'];
  if (parts.length) lines.push('', `⏰ พรุ่งนี้ (${thDate(target)}) ต้องรายงานผลให้ CEO / COO`, ...parts);
  if (appts.length) {
    const time = (await getSetting('appt_time', '16:00')) || '16:00';
    lines.push('', `📅 นัดประเมิน ${thDate(appts[0].plan.appt)} เวลา ${time} น. รวม ${appts.length} คน (แจ้งพนักงานทาง LINE แล้วเช้านี้)`,
      ...appts.slice(0, 15).map((r) => `• ${r.e.full_name}${r.e.department ? ` (${r.e.department})` : ''} · ${stageName(r.x.milestone_day).replace(/^แบบทดสอบ\s*/, '')}${r.a?.status === 'submitted' ? ' · ข้อเขียนยังไม่ได้ตรวจ' : !r.a || !['submitted', 'graded'].includes(r.a.status) ? ' · ยังไม่ได้ทำแบบทดสอบ' : ''}`));
  }
  if (backlog.n) lines.push('', `📥 ข้อเขียนรอตรวจทั้งหมด ${backlog.n} ชุด${backlog.hr ? ` (ผู้ตรวจให้คะแนนแล้ว รอ HR ยืนยัน ${backlog.hr} ชุด)` : ''}`);
  if (backlog.keyw) lines.push('', `🔑 แบบทดสอบรอเฉลย ${backlog.keyw} ชุด · พนักงานสอบแล้ว แต่ยังมีข้อตัวเลือกที่ไม่มีเฉลย คะแนนจะสรุปทันทีที่ใส่เฉลยในหลังบ้าน`);
  if (ev.hr || ev.ceo || ev.coo || ev.sup || ev.emp) {
    lines.push('', '📝 แบบประเมินทดลองงาน');
    if (ev.hr) lines.push(`• รอ HR ตรวจทานและเซ็น ${ev.hr} คน`);
    if (ev.ceo) lines.push(`• รอ CEO ให้ความเห็น ${ev.ceo} คน`);
    if (ev.coo) lines.push(`• รอ COO พิจารณาผล ${ev.coo} คน`);
    if (ev.sup) lines.push(`• รอหัวหน้าประเมิน ${ev.sup} คน`);
    if (ev.emp) lines.push(`• รอพนักงานเขียนความเห็น/เซ็นรับทราบ ${ev.emp} คน`);
    lines.push(`เปิดดู: ${appUrl()}/admin/review`);
  }
  lines.push('', `ตรวจได้ที่: ${appUrl()}/admin/grading`);
  const msg = text(lines.join('\n'));
  for (const h of hr) await push(h.line_user_id, msg);
  await q("INSERT INTO notification_log(kind, ok, detail) VALUES ('hr_prereport', true, $1)", [`${target} ${parts.join(' / ') || `รอตรวจ ${backlog.n}`}`]);
  return hr.length;
}

/** Upcoming + recent report days for the admin page. */
export async function reportCalendar(daysBack = 14, daysAhead = 21) {
  const { rows, today } = await loadPlans({ activeOnly: false });
  const from = addD(today, -daysBack), to = addD(today, daysAhead);
  const sent = await q('SELECT report_date::text d, milestone_day, sent_at FROM exec_reports WHERE report_date BETWEEN $1 AND $2', [from, to]);
  const sentMap = Object.fromEntries(sent.map((r) => [`${r.d}:${r.milestone_day}`, r.sent_at]));
  const groups = {};
  for (const r of rows) {
    const d = r.plan.report;
    if (d < from || d > to) continue;
    const k = `${d}:${r.x.milestone_day}`;
    const g = (groups[k] ||= { report_date: d, milestone_day: r.x.milestone_day, title: r.x.title, people: 0, graded: 0, grading: 0, sent_at: sentMap[k] || null });
    g.people++;
    if (r.a?.status === 'graded') g.graded++;
    if (r.a?.status === 'submitted') g.grading++;
  }
  return Object.values(groups).sort((a, b) => (a.report_date === b.report_date ? a.milestone_day - b.milestone_day : a.report_date < b.report_date ? -1 : 1));
}
