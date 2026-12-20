import { q, getSetting } from '@/lib/db';
import { lineConfigured, botInfo } from '@/lib/line';
import { appUrl, thDateTime } from '@/lib/util';
import SettingsClient from './SettingsClient';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const configured = lineConfigured();
  const [info, hr, execCode, hrCode, grace, notifyResult, logs, company, formNo, announcement, contact, richAt] = await Promise.all([
    configured ? botInfo() : null,
    q('SELECT id, display_name, created_at, role FROM hr_recipients ORDER BY role, id'),
    getSetting('exec_link_code'),
    getSetting('hr_link_code'),
    getSetting('grace_days', '3'),
    getSetting('notify_result', '0'),
    q(`SELECT l.*, e.full_name FROM notification_log l LEFT JOIN employees e ON e.id=l.employee_id ORDER BY l.created_at DESC LIMIT 40`),
    getSetting('company_name', ''),
    getSetting('form_no', ''),
    getSetting('hr_announcement', ''),
    getSetting('hr_contact', ''),
    getSetting('richmenu_at', ''),
  ]);
  return (
    <SettingsClient
      line={{ configured, bot: info?.ok ? { name: info.data.displayName, basicId: info.data.basicId, pic: info.data.pictureUrl } : null, error: info && !info.ok ? info.error : null }}
      webhookUrl={`${appUrl()}/api/line/webhook`}
      hr={hr.map((h) => ({ ...h, created_at: thDateTime(h.created_at) }))}
      hrCode={hrCode}
      execCode={execCode}
      grace={grace}
      company={company}
      formNo={formNo}
      announcement={announcement}
      contact={contact}
      richAt={richAt ? thDateTime(richAt) : ''}
      notifyResult={notifyResult}
      cronReady={!!process.env.CRON_SECRET}
      logs={logs.map((l) => ({ id: l.id, kind: l.kind, ok: l.ok, detail: l.detail, name: l.full_name, at: thDateTime(l.created_at) }))}
    />
  );
}
