'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/components/ui';

/** Hide or bring back the first-time setup checklist on the dashboard. */
export default function HideGuide({ show = false }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const set = async () => {
    setBusy(true);
    try { await api('/api/admin/settings', 'POST', { action: 'set', key: 'setup_hidden', value: show ? '0' : '1' }); router.refresh(); }
    catch { /* keep it visible */ }
    setBusy(false);
  };
  return <button type="button" className="link small" onClick={set} disabled={busy}>{show ? 'แสดงรายการเริ่มต้นใช้งาน' : 'ซ่อนรายการนี้'}</button>;
}
