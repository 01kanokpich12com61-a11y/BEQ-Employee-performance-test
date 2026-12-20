import { getAdmin, ROLES, randomDigits } from '@/lib/auth';
import { one, q } from '@/lib/db';
import AccountClient from './AccountClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'บัญชีของฉัน' };

export default async function AccountPage() {
  const me = await getAdmin();
  let line = null;
  if (!me.owner) {
    // Each person links their own LINE (to get their grading summary) with a personal 8-digit code.
    let u = await one('SELECT line_user_id, line_code FROM admin_users WHERE id=$1', [me.id]);
    if (!u.line_code) {
      const code = randomDigits(8);
      await q('UPDATE admin_users SET line_code=$2 WHERE id=$1', [me.id, code]);
      u = { ...u, line_code: code };
    }
    line = { linked: !!u.line_user_id, code: u.line_code };
  }
  return <AccountClient me={{ name: me.name, username: me.username, role: ROLES[me.role], owner: !!me.owner }} line={line} />;
}
