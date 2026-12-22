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
  return <BeqSheet emp={emp} rows={JSON.parse(JSON.stringify(rows))} stageParam={sp?.stage} usingForm={!!form} {...(await roundDates(emp.start_date))} />;
}

/** Appraisal date of each round (30/60/90 = whole months stepping back a day, 119 = end of probation). */
async function roundDates(start) {
  const hol = await q("SELECT d::text d FROM holidays");
  const cal = new WorkCalendar(hol.map((h) => h.d));
  const dates = Object.fromEntries(EVAL_STAGES.filter((s) => s !== 7).map((s) => [s, cal.reportDate(start, { milestone_day: s, count_mode: s === 119 ? 'calendar' : 'month' })]));
  return { dates, end: dates[119] };
}
