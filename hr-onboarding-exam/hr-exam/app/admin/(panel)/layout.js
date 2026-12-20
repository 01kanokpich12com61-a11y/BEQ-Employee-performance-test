import { redirect } from 'next/navigation';
import { getAdmin, ROLES } from '@/lib/auth';
import { one, getSetting } from '@/lib/db';
import Shell from '@/components/Shell';

export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }) {
  const me = await getAdmin();
  if (!me) redirect('/?hr=1');
  const [p, company] = await Promise.all([
    one("SELECT count(*)::int n FROM assignments WHERE status='submitted'"),
    getSetting('company_name', ''),
  ]);
  return <Shell pendingGrading={p?.n || 0} company={company} me={{ name: me.name, role: me.role, roleName: ROLES[me.role], owner: !!me.owner }}>{children}</Shell>;
}
