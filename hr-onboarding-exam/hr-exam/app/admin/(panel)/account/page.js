import { getAdmin, ROLES } from '@/lib/auth';
import AccountClient from './AccountClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'บัญชีของฉัน' };

export default async function AccountPage() {
  const me = await getAdmin();
  return <AccountClient me={{ name: me.name, username: me.username, role: ROLES[me.role], owner: !!me.owner }} />;
}
