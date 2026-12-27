'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, Modal } from '@/components/ui';

export default function RunDaily() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const check = async () => {
    setOpen(true); setBusy(true); setErr(''); setResult(null); setPreview(null);
    try { setPreview((await api('/api/admin/run-daily', 'POST', { dryRun: true })).summary); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const run = async () => {
    setBusy(true); setErr('');
    try { setResult((await api('/api/admin/run-daily', 'POST', {})).summary); router.refresh(); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <>
      <button className="btn ghost" onClick={check}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.6L20 9M20 4v5h-5M20 12a8 8 0 0 1-13.7 5.6L4 15M4 20v-5h5" /></svg> ตรวจและส่งแบบทดสอบตอนนี้</button>
      {open && (
        <Modal title="ตรวจรอบส่งแบบทดสอบ" onClose={() => setOpen(false)}>
          {busy && <p className="muted">กำลังตรวจ…</p>}
          {err && <div className="alert bad">{err}</div>}
          {preview && !result && (
            <>
              <p>ระบบทำงานเองทุกวัน 09:00 น. ปุ่มนี้ใช้สั่งรอบเพิ่มทันที (เช่น เพิ่งเพิ่มพนักงาน)</p>
              {preview.items.length === 0
                ? <div className="alert ok">ตอนนี้ไม่มีพนักงานที่ถึงกำหนดสอบรอบใหม่ (ระบบจะส่งรายการที่ค้างและการเตือนให้ด้วย)</div>
                : <>
                    <p>จะสร้างและส่งแบบทดสอบ {preview.items.length} รายการ:</p>
                    <ul className="small" style={{ maxHeight: 220, overflow: 'auto' }}>{preview.items.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  </>}
            </>
          )}
          {result && (
            <div className={`alert ${result.errors.length || result.failed ? 'warn' : 'ok'}`}>
              สร้างใหม่ {result.created} · ส่ง LINE สำเร็จ {result.sent} · ส่งไม่สำเร็จ {result.failed} · เตือน {result.reminders}
              {result.failed > 0 && <div className="small">รายการที่ส่งไม่สำเร็จดูได้ที่หน้า “การส่งแบบทดสอบ” (ส่วนใหญ่เพราะพนักงานยังไม่ผูก LINE)</div>}
              {result.errors.map((e, i) => <div key={i} className="small">• {e}</div>)}
            </div>
          )}
          <div className="actions">
            <button className="btn ghost" onClick={() => setOpen(false)}>ปิด</button>
            {preview && !result && <button className="btn" onClick={run} disabled={busy}>{busy ? 'กำลังส่ง…' : 'ยืนยันส่ง'}</button>}
          </div>
        </Modal>
      )}
    </>
  );
}
