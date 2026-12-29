'use client';
import { useState } from 'react';
import { api } from '@/components/ui';

export default function AccountClient({ me, line }) {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    if (f.next !== f.again) { setMsg({ ok: false, t: 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน' }); return; }
    setBusy(true); setMsg(null);
    try { await api('/api/admin/account', 'POST', { current: f.current, next: f.next }); setF({ current: '', next: '', again: '' }); setMsg({ ok: true, t: 'เปลี่ยนรหัสผ่านแล้ว เครื่องอื่นที่เข้าบัญชีนี้ค้างไว้จะต้องเข้าสู่ระบบใหม่' }); }
    catch (x) { setMsg({ ok: false, t: x.message }); }
    setBusy(false);
  };
  return (
    <>
      <div className="topbar"><h1>บัญชีของฉัน</h1></div>
      <div className="acc-grid">
      {line && (
        <div className="card">
          <h2>รับแจ้งเตือนทาง LINE</h2>
          {line.linked ? (
            <p className="small" style={{ margin: 0 }}><span className="pill ok">ผูก LINE แล้ว</span> จะได้สรุปงานที่รอคุณ (ข้อเขียนรอตรวจ · แบบประเมินรอคุณเซ็น) วันละครั้งตอน 17:00 (เฉพาะวันที่มีงาน)</p>
          ) : (
            <>
              <p className="small" style={{ marginTop: 0 }}>เพิ่มเพื่อน LINE OA ของบริษัท แล้วพิมพ์ข้อความนี้ในแชต เพื่อรับสรุปงานที่รอคุณ (ข้อเขียนรอตรวจ · แบบประเมินรอคุณเซ็น) วันละครั้งตอน 17:00</p>
              <div className="ac-code">ผู้ตรวจ {line.code}</div>
            </>
          )}
        </div>
      )}
      <div className="card">
        <div className="acc-head"><span className="acc-av" aria-hidden="true">{(me.name || '?').trim().slice(0, 1)}</span><div><h2 style={{ margin: 0 }}>{me.name}</h2>
        <p className="muted small" style={{ margin: 0 }}>ชื่อผู้ใช้ <code>{me.username}</code> · {me.role}</p></div></div>
        {me.owner ? (
          <div className="alert info">นี่คือบัญชีรหัสหลัก เปลี่ยนรหัสได้ที่ Vercel → Settings → Environment Variables → ADMIN_PASSWORD แล้วกด Redeploy
            · แนะนำให้สร้างบัญชีส่วนตัวในเมนู "ผู้ใช้หลังบ้าน" แล้วใช้บัญชีนั้นทำงานประจำวัน</div>
        ) : (
          <form onSubmit={save}>
            <h3 style={{ marginTop: 12 }}>เปลี่ยนรหัสผ่าน</h3>
            <label className="f"><span>รหัสผ่านปัจจุบัน</span><input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" required /></label>
            <label className="f"><span>รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)</span><input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" minLength={8} required /></label>
            <label className="f"><span>พิมพ์รหัสผ่านใหม่อีกครั้ง</span><input type="password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} autoComplete="new-password" minLength={8} required /></label>
            {msg && <div className={`alert ${msg.ok ? 'ok' : 'bad'}`}>{msg.t}</div>}
            <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'เปลี่ยนรหัสผ่าน'}</button>
          </form>
        )}
      </div>
      </div>
    </>
  );
}
