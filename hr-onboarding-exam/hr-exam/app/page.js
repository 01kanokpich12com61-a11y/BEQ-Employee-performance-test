import { getSetting } from '@/lib/db';
import Home from './Home';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'แบบทดสอบพนักงาน' };

export default async function Page() {
  let company = '';
  try { company = await getSetting('company_name', ''); } catch {}
  return <Home company={company} />;
}
