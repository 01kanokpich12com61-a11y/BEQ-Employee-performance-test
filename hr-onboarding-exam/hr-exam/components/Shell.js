'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Nav from './Nav';
import Logout from './Logout';

export default function Shell({ pendingEval = 0, pendingGrading = 0, company = '', me, children }) {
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
          <img className="side-mark" src="/brand-logo.png" alt="" width="30" height="30" />
          <span>แบบทดสอบพนักงาน{company && <small>{company}</small>}</span>
        </div>
        {me?.role !== 'grader' && <p className="side-pulse" title="ระบบส่งแบบทดสอบให้อัตโนมัติทุกวัน"><i aria-hidden /><span>ระบบอัตโนมัติ<br />ส่ง 09:00 · เตือน 17:00</span></p>}
        <Nav pendingGrading={pendingGrading} pendingEval={pendingEval} isAdmin={['admin', 'hr', 'coo', 'ceo'].includes(me?.role)} grader={me?.role === 'grader'} />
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
