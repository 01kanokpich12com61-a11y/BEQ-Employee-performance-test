'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Nav from './Nav';
import Logout from './Logout';

export default function Shell({ pendingGrading = 0, company = '', me, children }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  return (
    <div className="shell">
      <div className="mtop">
        <button type="button" aria-label="เปิดเมนู" onClick={() => setOpen(true)}>☰</button>
        <b>แบบทดสอบพนักงาน</b>
        {pendingGrading > 0 && <span className="badge" title="รอตรวจ">{pendingGrading}</span>}
      </div>
      <div className={`drawer-bg ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`side ${open ? 'open' : ''}`}>
        <div className="logo">
          <svg className="side-mark" viewBox="0 0 32 32" aria-hidden><rect width="32" height="32" rx="9" /><path d="M7 21.5c4-7 7.5-7 9-4s5 3 9-4.5" /><circle cx="7" cy="21.5" r="2.2" /><circle cx="16" cy="17.5" r="2.2" /><circle cx="25" cy="13" r="2.6" className="hot" /></svg>
          <span>แบบทดสอบพนักงาน{company && <small>{company}</small>}</span>
        </div>
        <p className="side-pulse" title="ระบบส่งแบบทดสอบให้อัตโนมัติทุกวัน"><i aria-hidden /><span>ระบบอัตโนมัติ<br />ส่ง 08:00 · เตือน 16:00</span></p>
        <Nav pendingGrading={pendingGrading} isAdmin={me?.role === 'admin'} />
        {me && (
          <div className="side-me">
            <span className="side-av" aria-hidden="true">{(me.name || '?').trim().slice(0, 1)}</span>
            <span className="side-who"><b>{me.name}</b><small>{me.roleName}</small></span>
          </div>
        )}
        <div className="side-acts">
          <Link href="/admin/account" className="link">บัญชีของฉัน</Link>
          <Logout />
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
