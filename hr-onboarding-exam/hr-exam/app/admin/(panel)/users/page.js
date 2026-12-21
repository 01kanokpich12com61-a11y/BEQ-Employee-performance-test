import { redirect } from 'next/navigation';
import { getAdmin, ROLES, requireFull, isManager } from '@/lib/auth';
import { q } from '@/lib/db';
import UsersClient from './UsersClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ผู้ใช้หลังบ้าน' };

export default async function UsersPage() {
  await requireFull();
  const me = await getAdmin();
  if (!isManager(me?.role)) redirect('/admin');
  const users = await q('SELECT id, username, display_name, role, active, last_login_at FROM admin_users ORDER BY active DESC, role, display_name');
  return <UsersClient users={JSON.parse(JSON.stringify(users))} roles={ROLES} meId={me.id} />;
}
