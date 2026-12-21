import { notFound, redirect } from 'next/navigation';
import { isAdmin, requireFull } from '@/lib/auth';
import { q, one, getSetting } from '@/lib/db';
import EvalSheet from './EvalSheet';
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
    if (!form) redirect('/admin/eval-form');
    const emp = { id: 'sample', emp_code: 'E0012', full_name: 'สมหญิง ใจดีมาก', nickname: 'หญิง', department: 'แผนกบุคคล', position: 'เจ้าหน้าที่บุคคล', start_date: '2026-12-01' };
    const note = 'ตั้งใจเรียนรู้งานดี เข้าใจขั้นตอนเร็ว ควรฝึกเรื่องการตรวจทานเอกสารให้ละเอียดขึ้น';
    const rows = EVAL_STAGES.map((stage, i) => ({ stage, absent: 0, personal: i % 2, sick: 0, other: 0, warnings: 0, result: 'continue',
      ratings: [5, 4, 4, 5, 4, 3, 5, 4, 4, 4], comments: Object.fromEntries(COMMENT_ROLES.map(([r]) => [r, note])) }));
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
  // The company's own PDF form is used once HR has uploaded it and placed boxes; ?form=system shows the built-in one.
  if (form && sp?.form !== 'system') return <FormSheet emp={emp} rows={JSON.parse(JSON.stringify(rows))} form={form} stageParam={sp?.stage} />;
  return <EvalSheet emp={emp} rows={JSON.parse(JSON.stringify(rows))} company={company} stageParam={sp?.stage} />;
}
