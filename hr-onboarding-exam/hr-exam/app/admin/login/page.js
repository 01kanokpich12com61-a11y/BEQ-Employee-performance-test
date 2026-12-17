'use client';
import { useState } from 'react';

export default function Login() {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="center-card" style={{ textAlign: 'left' }}>
      <h1>เข้าสู่ระบบ HR</h1>
      <p className="muted small">ระบบแจ้งเตือนและสอบวัดผลพนักงานตามอายุงาน</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true); setErr('');
          const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
          const j = await r.json().catch(() => ({}));
          if (r.ok) window.location.href = '/admin';
          else { setErr(j.error || 'เข้าสู่ระบบไม่สำเร็จ'); setBusy(false); }
        }}
      >
        <label className="f"><span>รหัสผ่าน</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus required />
        </label>
        {err && <div className="alert bad">{err}</div>}
        <button className="btn" style={{ width: '100%' }} disabled={busy}>{busy ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}</button>
      </form>
    </div>
  );
}
