'use client';
import { useEffect, useState } from 'react';
import StopChips from '@/components/StopChips';
import Brand from '@/components/Brand';
import SecretInput from '@/components/SecretInput';
import { stageLabel, stageName, isPeriodic } from '@/lib/stage';

const PREVIEW = [1, 7, 14, 30, 60, 90, 119].map((day) => ({ day, unit: 'วัน', state: 'ahead' }));

export default function Home({ company }) {
  const [empCode, setEmpCode] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [me, setMe] = useState(null);
  const [hrOpen, setHrOpen] = useState(false);
  const [hrPw, setHrPw] = useState('');
  const [hrUser, setHrUser] = useState('');
  const [hrErr, setHrErr] = useState('');
  const [hrBusy, setHrBusy] = useState(false);

  useEffect(() => {
    try { setEmpCode(localStorage.getItem('emp_code') || ''); setHrUser(localStorage.getItem('hr_user') || ''); } catch {}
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
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: hrUser, password: hrPw }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'เข้าสู่ระบบไม่สำเร็จ');
      try { localStorage.setItem('hr_user', hrUser.trim()); } catch {}
      window.location.href = '/admin';
    } catch (x) { setHrErr(x.message); setHrBusy(false); }
  };

  const firstName = me ? me.name.replace(/^\[TEST\]\s*/, '').split(/\s+/)[0] : '';

  return (
    <div className="hp">
      <header className="hp-nav">
        <div className="hp-wrap hp-nav-in">
          <Brand company={company} light />
          <button type="button" className="hp-hrbtn hp-hrhome" aria-label="เข้าหลังบ้าน" title="เข้าหลังบ้าน" onClick={() => { setHrOpen(true); setHrPw(''); setHrErr(''); }}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" /><path d="M5.5 9v11h13V9" /><path d="M10 20v-5.5h4V20" /></svg>
          </button>
        </div>
      </header>

      <main className="hp-wrap hp-grid">
        <section className="hp-intro">
          {me ? (
            <>
              <p className="hp-eyebrow">สวัสดี คุณ{firstName}</p>
              {me.today < 0 ? (
                <h1 className="hp-big"><span className="hp-numwrap"><span className="hp-num">{-me.today}</span></span><span className="hp-unit">วัน<br />ก่อนเริ่มงานวันแรก</span></h1>
              ) : me.today === 1 ? (
                <h1 className="hp-big"><span className="hp-unit">วันนี้วันแรก<br />ยินดีต้อนรับ</span></h1>
              ) : (
                <h1 className="hp-big"><span className="hp-numwrap"><span className="hp-num">{me.today}</span></span><span className="hp-unit">วันแล้ว<br />ที่คุณอยู่กับเรา</span></h1>
              )}
              <p className="hp-lead">{me.open.length ? 'มีแบบทดสอบรอคุณอยู่ ใช้เวลาไม่นาน ทำให้เสร็จภายในวันนี้นะ' : me.next ? `${me.next.periodic ? `รอบประเมินถัดไปคือ ${me.next.label}` : `${me.today < 0 ? 'แบบทดสอบด่านแรก' : 'ด่านต่อไป'}คือ ${me.next.label}`} ระบบจะส่งลิงก์ให้ทาง LINE ${me.next.sendIn > 0 ? `วันที่ ${me.next.sendOn}` : 'วันนี้'}` : 'ตอนนี้ยังไม่มีแบบทดสอบที่ต้องทำ'}</p>
            </>
          ) : (
            <>
              <h1 className="hp-big"><span className="hp-numwrap"><span className="hp-num">119</span></span><span className="hp-unit">วันแรก<br />ของคุณ</span></h1>
              <p className="hp-lead">เริ่มด้วยแบบทดสอบวันแรกหลังปฐมนิเทศ จากนั้นอีก 6 ด่าน ระบบส่งให้ทาง LINE ก่อนครบแต่ละด่าน 1 วัน ทำให้เสร็จในวันนั้น แล้วฝ่าย HR จะตรวจและรายงานผลต่อผู้บริหาร</p>
            </>
          )}
          <StopChips stops={me ? me.stops : PREVIEW} today={me ? me.today : 0} />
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
                      <span>{stageName(d.milestone)}</span>
                      <span className="hm-st ok" aria-label="ส่งแล้ว">✓</span>
                    </div>
                  ))}
                </div>
              )}
              <button type="button" className="xbtn ghost wide" style={{ marginTop: 24 }} onClick={() => { setMe(null); setErr(''); }}>ออกจากหน้านี้</button>
            </div>
          )}
        </section>
      </main>



      <footer className="hp-wrap hp-footer">
        <span>{company || 'แบบทดสอบพนักงาน'}</span>
        <span>มีปัญหาการใช้งาน ติดต่อฝ่าย HR</span>
      </footer>

      {hrOpen && (
        <div className="xs-bg" onMouseDown={(e) => e.target === e.currentTarget && !hrBusy && setHrOpen(false)}>
          <form className="xs" role="dialog" aria-label="เข้าสู่ระบบ HR" onSubmit={hrLogin}>
            <button type="button" className="xs-x" onClick={() => setHrOpen(false)} aria-label="ปิด">✕</button>
            <h2 className="hp-h2">เข้าหลังบ้าน</h2>
            <p className="hp-muted">สำหรับผู้ดูแลระบบ HR COO และ CEO</p>
            <label className="fld">
              <span>ชื่อผู้ใช้</span>
              <input value={hrUser} onChange={(e) => setHrUser(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="เช่น napa.hr" autoFocus={!hrUser} required />
            </label>
            <label className="fld">
              <span>รหัสผ่าน</span>
              <SecretInput value={hrPw} onChange={(e) => setHrPw(e.target.value)} autoComplete="current-password" autoFocus={!!hrUser} required />
            </label>
            {hrErr && <div className="note-err">{hrErr}</div>}
            <button className="xbtn primary wide" disabled={hrBusy || !hrPw || !hrUser.trim()}>{hrBusy ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}</button>
          </form>
        </div>
      )}
    </div>
  );
}
