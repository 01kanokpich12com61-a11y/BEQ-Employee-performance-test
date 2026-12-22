import { notFound, redirect } from 'next/navigation';
import { isAdmin, requireFull } from '@/lib/auth';
import { q, one, getSetting } from '@/lib/db';
import BeqSheet from './BeqSheet';
import { WorkCalendar } from '@/lib/workcal';
import FormSheet from './FormSheet';
import { EVAL_STAGES, COMMENT_ROLES } from '@/lib/evaluation';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'แบบประเมินผลการทดลองงาน' };

export default async function PrintEval({ params, searchParams }) {
  await requireFull();
  if (!(await isAdmin())) redirect('/?hr=1');
  const { id } = await params;
  const sp = await searchParams;
  if (id === 'sample') {
    // Test print of the uploaded form with made-up data, so HR can check box positions on paper.
    const form = await one("SELECT pages, fields, extract(epoch from updated_at)::bigint::text v FROM eval_form WHERE id=1 AND jsonb_array_length(fields) > 0");
    const emp = { id: 'sample', emp_code: 'E0012', full_name: 'สมหญิง ใจดีมาก', nickname: 'หญิง', department: 'แผนกบุคคล', position: 'เจ้าหน้าที่บุคคล', start_date: '2026-12-01' };
    const note = 'ตั้งใจเรียนรู้งานดี เข้าใจขั้นตอนเร็ว ควรฝึกเรื่องการตรวจทานเอกสารให้ละเอียดขึ้น';
    const rows = EVAL_STAGES.map((stage, i) => ({ stage, absent: 0, personal: i % 2, sick: 0, other: 0, warnings: 0, result: 'continue',
      ratings: [5, 4, 4, 5, 4, 3, 5, 4, 4, 4], comments: Object.fromEntries(COMMENT_ROLES.map(([r]) => [r, note])) }));
    if (!form || sp?.form !== 'upload') return <BeqSheet emp={emp} rows={rows} stageParam={sp?.stage} {...(await roundDates(emp.start_date))} />;
    return <FormSheet emp={emp} rows={rows} form={form} stageParam={sp?.stage} />;
  }
  if (!/^\d+$/.test(id)) notFound();
  const emp = await one(`SELECT id, emp_code, full_name, nickname, department, position, start_date::text start_date FROM employees WHERE id=$1`, [id]);
  if (!emp) notFound();
  const [rows, company, form] = await Promise.all([
    q('SELECT * FROM evaluations WHERE employee_id=$1 ORDER BY stage', [id]),
    getSetting('company_name', ''),
    one("SELECT pages, fields, extract(epoch from updated_at)::bigint::text v FROM eval_form WHERE id=1 AND jsonb_array_length(fields) > 0"),
  ]);
  // Default: built-in copy of BEQ's forms. ?form=upload prints on the PDF HR uploaded (menu แบบฟอร์มประเมิน), if any.
  if (form && sp?.form === 'upload') return <FormSheet emp={emp} rows={JSON.parse(JSON.stringify(rows))} form={form} stageParam={sp?.stage} />;
  const rd = await roundDates(emp.start_date);
  return <BeqSheet emp={emp} rows={JSON.parse(JSON.stringify(rows))} stageParam={sp?.stage} usingForm={!!form} {...rd} docs={await docNumbers(emp.id, rd.dates, whichForm(sp?.stage, rows))} />;
}

/** Appraisal date of each round (30/60/90 = whole months stepping back a day, 119 = end of probation). */
async function roundDates(start) {
  const hol = await q("SELECT d::text d FROM holidays");
  const cal = new WorkCalendar(hol.map((h) => h.d));
  const dates = Object.fromEntries(EVAL_STAGES.map((s) => [s, cal.reportDate(start, { milestone_day: s, count_mode: s === 7 || s === 119 ? 'calendar' : 'month' })]));
  return { dates, end: dates[119] };
}

/**
 * Document number and Rev. date for each form: FM-HR-BEQ-<พ.ศ. yy><mm>-<001…>, by the month of the appraisal
 * (7-day form: day 7; 30–119 form: the 30-day appraisal), numbered in issue order within that month.
 */
async function docNumbers(empId, dates, which) {
  const out = {};
  // form 1 = all rounds 7–119 on one sheet: numbered by the 7-day appraisal
  for (const [form, iso] of [[which, dates[which === 1 ? 7 : which]]]) {
    if (!iso) continue;
    const [y, m, d] = iso.split('-');
    const yymm = `${String(Number(y) + 543).slice(-2)}${m}`;
    let row = await one('SELECT yymm, seq FROM eval_docs WHERE employee_id=$1 AND form=$2', [empId, form]);
    for (let tries = 0; !row && tries < 5; tries++) {
      try {
        row = await one(
          `INSERT INTO eval_docs (employee_id, form, yymm, seq)
           SELECT $1, $2, $3, COALESCE(MAX(seq), 0) + 1 FROM eval_docs WHERE yymm=$3
           ON CONFLICT (employee_id, form) DO NOTHING RETURNING yymm, seq`, [empId, form, yymm]);
        row ||= await one('SELECT yymm, seq FROM eval_docs WHERE employee_id=$1 AND form=$2', [empId, form]);
      } catch { /* two prints at once took the same number: try again */ }
    }
    if (row) out[form] = { code: `FM-HR-BEQ-${row.yymm}-${String(row.seq).padStart(3, '0')}`, rev: `Rev.${d}/${m}/${y}` };
  }
  return out;
}

/** Same choice as BeqSheet: ?stage=7 → 7-day form, 30+ → 30–119 form, otherwise the latest saved round. */
function whichForm(stage, rows) {
  if (stage === 'all') return 1;
  const n = Number(stage);
  if (n === 7) return 7;
  if (n >= 30) return 30;
  return (rows.at(-1)?.stage || 7) === 7 ? 7 : 30;
}
