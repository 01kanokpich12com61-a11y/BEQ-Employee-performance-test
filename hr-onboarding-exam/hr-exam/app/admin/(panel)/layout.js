import { redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth';
import { one } from '@/lib/db';
import Nav from '@/components/Nav';
import Logout from '@/components/Logout';

export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }) {
  if (!(await isAdmin())) redirect('/admin/login');
  const p = await one("SELECT count(*)::int n FROM assignments WHERE status='submitted'");
  return (
    <div className="shell">
      <aside className="side">
        <div className="logo">ระบบแบบทดสอบพนักงานใหม่<small>HR Onboarding Exam</small></div>
        <Nav pendingGrading={p?.n || 0} />
        <form><Logout /></form>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
