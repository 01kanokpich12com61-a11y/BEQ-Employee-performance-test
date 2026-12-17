'use client';
import { useEffect, useState } from 'react';
import DayRuler from '@/components/DayRuler';
import Brand from '@/components/Brand';
import SecretInput from '@/components/SecretInput';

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

  useEffect(() => {
    try { setEmpCode(localStorage.getItem('emp_code') || ''); } catch {}
    if (new URLSearchParams(window.location.search).get('hr') === '1') setHrOpen(true);
  }, []);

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

  const firstName = me ? me.name.replace(/^\[TEST\]\s*/, '').split(/\s+/)[0] : '';

  return (
    <div className="hp">
      <header className="hp-nav">
        <div className="hp-wrap hp-nav-in">
          <Brand company={company} light />
          <button type="button" className="hp-hrbtn" onClick={() => { setHrOpen(true); setHrPw(''); setHrErr(''); }}>สำหรับฝ่าย HR</button>
        </div>
      </header>

      <main className="hp-wrap hp-grid">
        <section className="hp-intro">
          {me ? (
            <>
              <p className="hp-eyebrow">สวัสดี คุณ{firstName}</p>
              <h1 className="hp-big"><span className="hp-num">{me.today}</span><span className="hp-unit">วันแล้ว<br />ที่คุณอยู่กับเรา</span></h1>
              <p className="hp-lead">{me.open.length ? 'มีแบบทดสอบรอคุณอยู่ ใช้เวลาไม่นาน ทำให้เสร็จภายในวันนี้นะ' : me.next ? `ด่านต่อไปคือ ${me.next.milestone} วัน อีก ${me.next.inDays} วัน ระบบจะส่งลิงก์ให้ทาง LINE` : 'คุณผ่านเส้นทางทดลองงานครบทุกด่านแล้ว'}</p>
            </>
          ) : (
            <>
              <h1 className="hp-big"><span className="hp-num">119</span><span className="hp-unit">วันแรก<br />ของคุณ</span></h1>
              <p className="hp-lead">ช่วงทดลองงานมีแบบทดสอบ 6 ด่าน ระบบส่งให้ทาง LINE ก่อนถึงแต่ละด่าน 1 วัน ทำให้เสร็จในวันนั้น แล้วฝ่าย HR จะตรวจและรายงานผลต่อผู้บริหาร</p>
            </>
          )}
          <div className="hp-ruler-in"><DayRuler stops={me ? me.stops : PREVIEW} today={me ? me.today : 0} /></div>
        </section>

        <section className="hp-card">
          {!me ? (
            <form onSubmit={lookup}>
              <h2 className="hp-h2">ดูแบบทดสอบของฉัน</h2>
              <p className="hp-muted">ใช้รหัสพนักงาน และรหัสส่วนตัว 6 หลักที่ได้จากฝ่าย HR (รหัสเดียวกับที่ใช้ผูก LINE)</p>
              <label className="fld">
                <span>รหัสพนักงาน</span>
                <input value={empCode} onChange={(e) => setEmpCode(e.target.value)} autoComplete="username" autoCapitalize="characters" placeholder="EMP001" required />
              </label>
              <label className="fld">
                <span>รหัสส่วนตัว</span>
                <SecretInput value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="off" placeholder="6 หลัก" className="fld-pin" maxLength={6} required />
              </label>
              {err && <div className="note-err">{err}</div>}
              <button className="xbtn primary wide" disabled={busy || pin.length !== 6 || !empCode.trim()}>{busy ? 'กำลังตรวจสอบ…' : 'ดูแบบทดสอบของฉัน'}</button>
              <p className="hp-foot">ลืมรหัสส่วนตัว สอบถามฝ่าย HR ได้เลย</p>
            </form>
          ) : (
            <div>
              {me.open.length > 0 ? (
                <>
                  <h2 className="hp-h2">{me.open.length === 1 ? 'แบบทดสอบที่รอคุณ' : `แบบทดสอบที่รอคุณ ${me.open.length} ชุด`}</h2>
                  <div className="hm-list">
                    {me.open.map((o) => (
                      <a key={o.token} href={`/exam/${o.token}`} className="hm-exam">
                        <span className="hm-day">{o.milestone}<small>วัน</small></span>
                        <span className="hm-txt">
                          <b>{o.title.split(':').slice(1).join(':').trim() || o.title}</b>
                          <small className={o.overdue ? 'late' : ''}>{o.overdue ? `เลยกำหนดแล้ว ${o.due}` : `ส่งภายใน ${o.due}`}</small>
                        </span>
                        <span className="hm-go">{o.started ? 'ทำต่อ' : 'เริ่มทำ'}</span>
                      </a>
                    ))}
                  </div>
                </>
              ) : (
                <h2 className="hp-h2">ไม่มีแบบทดสอบค้าง</h2>
              )}
              {me.done.length > 0 && (
                <div className="hm-done">
                  <p className="hp-label">ทำไปแล้ว</p>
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
              <button type="button" className="xbtn ghost wide" style={{ marginTop: 24 }} onClick={() => { setMe(null); setErr(''); }}>ออกจากหน้านี้</button>
            </div>
          )}
        </section>
      </main>

      <section className="hp-wrap hp-ruler hp-ruler-out" aria-label="เส้นทางทดลองงาน">
        <DayRuler stops={me ? me.stops : PREVIEW} today={me ? me.today : 0} />
      </section>

      {!me && (
        <section className="hp-wrap hp-how" aria-label="ขั้นตอน">
          <h2 className="hp-how-h">ทำงานอย่างไร</h2>
          <ol className="hp-steps">
            <li>
              <span className="hp-step-n">วันแรก</span>
              <div><b>ผูก LINE ครั้งเดียว</b><p>เพิ่มเพื่อน LINE ของบริษัท แล้วพิมพ์รหัสส่วนตัว 6 หลักที่ได้จาก HR</p></div>
            </li>
            <li>
              <span className="hp-step-n">ก่อนครบ 1 วัน</span>
              <div><b>ได้ลิงก์แบบทดสอบ</b><p>ลิงก์ส่งมาทาง LINE ตอน 8 โมงเช้า แตะเปิดแล้วทำให้เสร็จภายในวันนั้น</p></div>
            </li>
            <li>
              <span className="hp-step-n">วันครบด่าน</span>
              <div><b>HR ตรวจและรายงานผล</b><p>ฝ่าย HR ตรวจคำตอบ แล้วรายงานผลต่อผู้บริหาร</p></div>
            </li>
          </ol>
        </section>
      )}

      <footer className="hp-wrap hp-footer">
        <span>{company || 'แบบทดสอบพนักงาน'}</span>
        <span>มีปัญหาการใช้งาน ติดต่อฝ่าย HR</span>
      </footer>

      {hrOpen && (
        <div className="xs-bg" onMouseDown={(e) => e.target === e.currentTarget && !hrBusy && setHrOpen(false)}>
          <form className="xs" role="dialog" aria-label="เข้าสู่ระบบ HR" onSubmit={hrLogin}>
            <button type="button" className="xs-x" onClick={() => setHrOpen(false)} aria-label="ปิด">✕</button>
            <h2 className="hp-h2">เข้าหลังบ้าน HR</h2>
            <p className="hp-muted">สำหรับเจ้าหน้าที่ฝ่ายบุคคลเท่านั้น</p>
            <label className="fld">
              <span>รหัสผ่าน</span>
              <SecretInput value={hrPw} onChange={(e) => setHrPw(e.target.value)} autoComplete="current-password" autoFocus required />
            </label>
            {hrErr && <div className="note-err">{hrErr}</div>}
            <button className="xbtn primary wide" disabled={hrBusy || !hrPw}>{hrBusy ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}</button>
          </form>
        </div>
      )}
    </div>
  );
}
