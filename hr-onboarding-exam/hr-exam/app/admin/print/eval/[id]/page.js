import { notFound, redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { q, one, getSetting } from '@/lib/db';
import EvalSheet from './EvalSheet';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'แบบประเมินผลการทดลองงาน' };

export default async function PrintEval({ params, searchParams }) {
  if (!(await isAdmin())) redirect('/?hr=1');
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const emp = await one(`SELECT id, full_name, nickname, department, position, start_date::text start_date FROM employees WHERE id=$1`, [id]);
  if (!emp) notFound();
  const [rows, company, formNo] = await Promise.all([
    q('SELECT * FROM evaluations WHERE employee_id=$1 ORDER BY stage', [id]),
    getSetting('company_name', ''),
    getSetting('form_no', ''),
  ]);
  return <EvalSheet emp={emp} rows={JSON.parse(JSON.stringify(rows))} company={company} formNo={formNo} stageParam={sp?.stage} />;
}
