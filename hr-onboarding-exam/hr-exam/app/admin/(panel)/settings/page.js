import { requireFull } from '@/lib/auth';
import { q, getSetting } from '@/lib/db';
import { lineConfigured, botInfo, messageQuota, getWebhook } from '@/lib/line';
import { appUrl, thDateTime } from '@/lib/util';
import SettingsClient from './SettingsClient';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireFull();
  const configured = lineConfigured();
  const hook = configured ? await getWebhook().catch(() => null) : null;
  const [info, hr, execCode, hrCode, grace, notifyResult, logs, company, announcement, contact, richAt, quota, remindEmp, hrEach, pushes, apptTime, apptPlace] = await Promise.all([
    configured ? botInfo() : null,
    q('SELECT id, display_name, created_at, role FROM hr_recipients ORDER BY role, id'),
    getSetting('exec_link_code'),
    getSetting('hr_link_code'),
    getSetting('grace_days', '3'),
    getSetting('notify_result', '0'),
    q(`SELECT l.*, e.full_name FROM notification_log l LEFT JOIN employees e ON e.id=l.employee_id ORDER BY l.created_at DESC LIMIT 40`),
    getSetting('company_name', ''),
    getSetting('hr_announcement', ''),
    getSetting('hr_contact', ''),
    getSetting('richmenu_at', ''),
    configured ? messageQuota().catch(() => null) : null,
    getSetting('remind_employee', '1'),
    getSetting('hr_alert_each', '0'),
    // Rough split of this month's pushes by kind, from our own log.
    q(`SELECT kind, count(*)::int n FROM notification_log
        WHERE ok AND kind IN ('exam_link','reminder','hr_alert','hr_report','hr_prereport','exec_report','result','grader_digest','grader_urgent','appointment')
          AND created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Bangkok') GROUP BY kind`),
    getSetting('appt_time', '16:00'),
    getSetting('appt_place', ''),
  ]);
  const backupAt = await getSetting('backup_at', '');
  return (
    <SettingsClient
      line={{ configured, bot: info?.ok ? { name: info.data.displayName, basicId: info.data.basicId, pic: info.data.pictureUrl } : null, error: info && !info.ok ? info.error : null }}
      webhookUrl={`${appUrl()}/api/line/webhook`}
      lineHook={hook?.ok ? { url: hook.data?.endpoint || '', active: !!hook.data?.active } : null}
      hr={hr.map((h) => ({ ...h, created_at: thDateTime(h.created_at) }))}
      hrCode={hrCode}
      execCode={execCode}
      grace={grace}
      company={company}
      announcement={announcement}
      contact={contact}
      richAt={richAt ? thDateTime(richAt) : ''}
      quota={quota}
      remindEmp={remindEmp}
      hrEach={hrEach}
      pushes={Object.fromEntries(pushes.map((p) => [p.kind, p.n]))}
      notifyResult={notifyResult}
      appt={{ time: apptTime || '16:00', place: apptPlace || '' }}
      backupAt={backupAt}
      cronReady={!!process.env.CRON_SECRET}
      logs={logs.map((l) => ({ id: l.id, kind: l.kind, ok: l.ok, detail: l.detail, name: l.full_name, at: thDateTime(l.created_at) }))}
    />
  );
}
