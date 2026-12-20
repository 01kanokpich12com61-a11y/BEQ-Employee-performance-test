import { notFound, redirect } from 'next/navigation';
import { isAdmin, requireFull } from '@/lib/auth';
import { q, one, getSetting } from '@/lib/db';
import EvalSheet from './EvalSheet';
import FormSheet from './FormSheet';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'แบบประเมินผลการทดลองงาน' };

export default async function PrintEval({ params, searchParams }) {
  await requireFull();
  if (!(await isAdmin())) redirect('/?hr=1');
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const emp = await one(`SELECT id, emp_code, full_name, nickname, department, position, start_date::text start_date FROM employees WHERE id=$1`, [id]);
  if (!emp) notFound();
  const [rows, company, formNo, form] = await Promise.all([
    q('SELECT * FROM evaluations WHERE employee_id=$1 ORDER BY stage', [id]),
    getSetting('company_name', ''),
    getSetting('form_no', ''),
    one("SELECT pages, fields, extract(epoch from updated_at)::bigint::text v FROM eval_form WHERE id=1 AND jsonb_array_length(fields) > 0"),
  ]);
  // The company's own PDF form is used once HR has uploaded it and placed boxes; ?form=system shows the built-in one.
  if (form && sp?.form !== 'system') return <FormSheet emp={emp} rows={JSON.parse(JSON.stringify(rows))} form={form} stageParam={sp?.stage} />;
  return <EvalSheet emp={emp} rows={JSON.parse(JSON.stringify(rows))} company={company} formNo={formNo} stageParam={sp?.stage} />;
}
