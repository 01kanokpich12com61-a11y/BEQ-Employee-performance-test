'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Nav from './Nav';
import Logout from './Logout';

export default function Shell({ pendingGrading = 0, company = '', children }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  return (
    <div className="shell">
      <div className="mtop">
        <button type="button" aria-label="เปิดเมนู" onClick={() => setOpen(true)}>☰</button>
        <b>{company ? `${company} · ` : ''}HR แบบทดสอบ</b>
        {pendingGrading > 0 && <span className="badge" title="รอตรวจ">{pendingGrading}</span>}
      </div>
      <div className={`drawer-bg ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`side ${open ? 'open' : ''}`}>
        <div className="logo">{company || 'ระบบแบบทดสอบพนักงานใหม่'}<small>{company ? 'ระบบแบบทดสอบพนักงานใหม่' : 'HR Onboarding Exam'}</small></div>
        <Nav pendingGrading={pendingGrading} />
        <div style={{ marginTop: 24, padding: '0 10px' }}><Logout /></div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
