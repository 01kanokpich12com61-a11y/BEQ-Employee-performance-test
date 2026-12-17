import { q, getSetting } from '@/lib/db';
import { lineConfigured, botInfo } from '@/lib/line';
import { appUrl, thDateTime } from '@/lib/util';
import SettingsClient from './SettingsClient';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const configured = lineConfigured();
  const [info, hr, hrCode, grace, notifyResult, logs, company] = await Promise.all([
    configured ? botInfo() : null,
    q('SELECT id, display_name, created_at FROM hr_recipients ORDER BY id'),
    getSetting('hr_link_code'),
    getSetting('grace_days', '3'),
    getSetting('notify_result', '0'),
    q(`SELECT l.*, e.full_name FROM notification_log l LEFT JOIN employees e ON e.id=l.employee_id ORDER BY l.created_at DESC LIMIT 40`),
    getSetting('company_name', ''),
  ]);
  return (
    <SettingsClient
      line={{ configured, bot: info?.ok ? { name: info.data.displayName, basicId: info.data.basicId, pic: info.data.pictureUrl } : null, error: info && !info.ok ? info.error : null }}
      webhookUrl={`${appUrl()}/api/line/webhook`}
      hr={hr.map((h) => ({ ...h, created_at: thDateTime(h.created_at) }))}
      hrCode={hrCode}
      grace={grace}
      company={company}
      notifyResult={notifyResult}
      cronReady={!!process.env.CRON_SECRET}
      logs={logs.map((l) => ({ id: l.id, kind: l.kind, ok: l.ok, detail: l.detail, name: l.full_name, at: thDateTime(l.created_at) }))}
    />
  );
}
