import { redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { one, getSetting } from '@/lib/db';
import Shell from '@/components/Shell';

export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }) {
  if (!(await isAdmin())) redirect('/admin/login');
  const [p, company] = await Promise.all([
    one("SELECT count(*)::int n FROM assignments WHERE status='submitted'"),
    getSetting('company_name', ''),
  ]);
  return <Shell pendingGrading={p?.n || 0} company={company}>{children}</Shell>;
}
