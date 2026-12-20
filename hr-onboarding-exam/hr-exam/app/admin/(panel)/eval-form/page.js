import { requireFull } from '@/lib/auth';
import { one } from '@/lib/db';
import FormEditor from './FormEditor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'แบบฟอร์มประเมิน' };

export default async function EvalFormPage() {
  await requireFull();
  const t = await one('SELECT file_name, pages, fields, extract(epoch from updated_at)::bigint::text v FROM eval_form WHERE id=1');
  return <FormEditor initial={t ? JSON.parse(JSON.stringify(t)) : null} />;
}
