import { redirect } from 'next/navigation';
import { getAdmin, ROLES } from '@/lib/auth';
import { one, getSetting } from '@/lib/db';
import Shell from '@/components/Shell';
import { GRADERS_OF_X } from '@/lib/graders';
import { waitingFor } from '@/lib/evalFlow';

export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }) {
  const me = await getAdmin();
  if (!me) redirect('/?hr=1');
  const [p, company, evals] = await Promise.all([
    me.role === 'grader'
      ? one(`SELECT count(*)::int n FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE a.status='submitted' AND NOT a.hr_pending AND NOT a.essays_ok AND $1::int = ANY(${GRADERS_OF_X})`, [me.id])
      : one("SELECT count(*)::int n FROM assignments WHERE status='submitted' AND (hr_pending OR NOT essays_ok)"),
    getSetting('company_name', ''),
    waitingFor(me).catch(() => []),
  ]);
  return <Shell pendingGrading={p?.n || 0} pendingEval={evals.length} company={company} me={{ name: me.name, role: me.role, roleName: ROLES[me.role], owner: !!me.owner }}>{children}</Shell>;
}
