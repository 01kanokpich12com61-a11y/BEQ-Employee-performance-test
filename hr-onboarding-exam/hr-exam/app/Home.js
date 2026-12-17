'use client';
import { useEffect, useState } from 'react';
import Journey from '@/components/Journey';

const PREVIEW = [7, 14, 30, 60, 90, 119].map((day) => ({ day, state: 'ahead' }));

export default function Home({ company }) {
  const [empCode, setEmpCode] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [me, setMe] = useState(null);
  const [hrOpen, setHrOpen] = useState(false);
  const [hrPw, setHrPw] = useState('');
  const [hrErr, setHrErr] = useState('');
  const [hrBusy, setHrBusy] = useState(false);

  const hrLogin = async (e) => {
    e.preventDefault();
    setHrBusy(true); setHrErr('');
    try {
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: hrPw }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'เข้าสู่ระบบไม่สำเร็จ');
      window.location.href = '/admin';
    } catch (x) { setHrErr(x.message); setHrBusy(false); }
  };

  // Remember the employee code (never the personal code) so returning is one field.
  useEffect(() => { try { setEmpCode(localStorage.getItem('emp_code') || ''); } catch {} }, []);

  const lookup = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ emp_code: empCode, code: pin }) });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j.error || 'เข้าสู่ระบบไม่สำเร็จ');
      try { localStorage.setItem('emp_code', empCode.trim()); } catch {}
      setMe(j); setPin(''); window.scrollTo(0, 0);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  const firstName = me ? me.name.replace(/^\[TEST\]\s*/, '').split(/\s+/)[0] : '';

  return (
    <div className="xi home">
      <section className="xi-hero">
        <div className="xi-hero-in">
          {company && <div className="xi-co">{company}</div>}
          {me ? (
            <>
              <h1 className="xi-hello">สวัสดีคุณ{firstName}</h1>
              <p className="xi-today">วันนี้เป็นวันที่ <b>{me.today}</b> ของคุณกับเรา</p>
              <Journey stops={me.stops} today={me.today} />
            </>
          ) : (
            <>
              <h1 className="xi-hello">120 วันแรกของคุณ</h1>
              <p className="xi-today">ระหว่างทดลองงาน คุณจะได้ทำแบบทดสอบสั้น ๆ 6 ครั้ง เพื่อเช็กว่าพร้อมแค่ไหน</p>
              <Journey stops={PREVIEW} today={0} />
            </>
          )}
        </div>
      </section>

      <section className="xi-sheet">
        <div className="xi-sheet-in">
          {!me ? (
            <form onSubmit={lookup} className="hm-form">
              <h2 className="xi-subject">ดูแบบทดสอบของฉัน</h2>
              <p className="xi-desc">ใช้รหัสพนักงาน และรหัสส่วนตัว 6 หลักที่ได้รับจากฝ่าย HR ในวันแรก (รหัสเดียวกับที่ใช้ผูก LINE)</p>
              <label className="hm-field">
                <span>รหัสพนักงาน</span>
                <input value={empCode} onChange={(e) => setEmpCode(e.target.value)} autoComplete="username" autoCapitalize="characters" placeholder="เช่น EMP001" required />
              </label>
              <label className="hm-field">
                <span>รหัสส่วนตัว 6 หลัก</span>
                <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" placeholder="••••••" className="hm-pin" required />
              </label>
              {err && <div className="xs-err">{err}</div>}
              <button className="xbtn primary wide" disabled={busy || pin.length !== 6 || !empCode.trim()}>{busy ? 'กำลังตรวจสอบ…' : 'ดูแบบทดสอบของฉัน'}</button>
              <p className="hm-help">ลืมรหัสส่วนตัว สอบถามฝ่าย HR ได้เลย</p>
            </form>
          ) : (
            <div>
              {me.open.length > 0 ? (
                <>
                  <h2 className="xi-subject">{me.open.length === 1 ? 'มีแบบทดสอบรอคุณอยู่' : `มีแบบทดสอบรอคุณอยู่ ${me.open.length} ชุด`}</h2>
                  <div className="hm-list">
                    {me.open.map((o) => (
                      <a key={o.token} href={`/exam/${o.token}`} className="hm-exam">
                        <span className="hm-day">{o.milestone}<small>วัน</small></span>
                        <span className="hm-txt">
                          <b>{o.title.split(':').slice(1).join(':').trim() || o.title}</b>
                          <small className={o.overdue ? 'late' : ''}>{o.overdue ? `เลยกำหนดแล้ว (${o.due})` : `ส่งภายใน ${o.due}`}</small>
                        </span>
                        <span className="hm-go">{o.started ? 'ทำต่อ' : 'เริ่มทำ'}</span>
                      </a>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <h2 className="xi-subject">ตอนนี้ไม่มีแบบทดสอบค้าง</h2>
                  <p className="xi-desc">{me.next ? `แบบทดสอบชุดต่อไปคือด่าน ${me.next.milestone} วัน อีก ${me.next.inDays} วัน ระบบจะส่งลิงก์ให้ทาง LINE` : 'คุณทำแบบทดสอบครบทุกด่านแล้ว'}</p>
                </>
              )}

              {me.done.length > 0 && (
                <div className="hm-done">
                  <h3>ทำไปแล้ว</h3>
                  {me.done.map((d) => (
                    <div key={d.milestone} className="hm-row">
                      <span>ด่าน {d.milestone} วัน</span>
                      <span className={`hm-st ${d.status === 'graded' ? (d.passed ? 'ok' : 'no') : 'wait'}`}>
                        {d.status === 'graded' ? (d.passed ? 'ผ่าน' : 'ยังไม่ผ่าน') : 'รอ HR ตรวจ'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <button type="button" className="xbtn ghost wide" style={{ marginTop: 22 }} onClick={() => { setMe(null); setErr(''); }}>ออกจากหน้านี้</button>
            </div>
          )}
          <button type="button" className="hm-hr" onClick={() => { setHrOpen(true); setHrPw(''); setHrErr(''); }}>สำหรับฝ่าย HR: เข้าหลังบ้าน</button>
        </div>
      </section>

      {hrOpen && (
        <div className="xs-bg" onMouseDown={(e) => e.target === e.currentTarget && !hrBusy && setHrOpen(false)}>
          <form className="xs" role="dialog" aria-label="เข้าสู่ระบบ HR" onSubmit={hrLogin}>
            <button type="button" className="xs-x" onClick={() => setHrOpen(false)} aria-label="ปิด">✕</button>
            <h2 className="xs-h">เข้าหลังบ้าน HR</h2>
            <p className="xs-p">ใส่รหัสผ่านของฝ่าย HR</p>
            <label className="hm-field">
              <span>รหัสผ่าน</span>
              <input type="password" value={hrPw} onChange={(e) => setHrPw(e.target.value)} autoComplete="current-password" autoFocus required />
            </label>
            {hrErr && <div className="xs-err">{hrErr}</div>}
            <button className="xbtn primary wide" disabled={hrBusy || !hrPw}>{hrBusy ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}</button>
          </form>
        </div>
      )}
    </div>
  );
}
