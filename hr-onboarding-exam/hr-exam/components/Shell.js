'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Nav, { I } from './Nav';
import Logout from './Logout';

export default function Shell({ pendingEval = 0, pendingGrading = 0, company = '', me, children }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  // highlight the tapped menu item at once, and show a thin progress bar until the new page arrives
  const [pending, setPending] = useState(null);
  useEffect(() => { setPending(null); }, [path]);
  const go = (href) => (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    const here = href === '/admin' ? path === '/admin' : path === href || path.startsWith(href + '/');
    if (!here) setPending(href);
    setOpen(false);
  };
  const isOn = (href) => (pending ? pending === href : href === '/admin' ? path === '/admin' : path.startsWith(href));
  useEffect(() => { setOpen(false); }, [path]);
  const grader = me?.role === 'grader';
  const tabs = [
    ...(grader ? [] : [['/admin', 'ภาพรวม', 'home', 0], ['/admin/employees', 'พนักงาน', 'users', 0]]),
    ['/admin/grading', 'ตรวจ', 'check', pendingGrading],
    ['/admin/review', 'ประเมิน', 'sign', pendingEval],
  ];
  return (
    <div className="shell">
      <div className="mtop">
        <img className="mtop-mark" src="/brand-logo.png" alt="" width="28" height="28" />
        <b>แบบทดสอบพนักงาน</b>
        <button type="button" aria-label="เปิดเมนู" onClick={() => setOpen(true)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h10" /></svg>
        </button>
      </div>
      <div className={`drawer-bg ${open ? 'open' : ''}`} onClick={() => setOpen(false)} />
      <aside className={`side ${open ? 'open' : ''}`}>
        <div className="logo">
          <img className="side-mark" src="/brand-logo.png" alt="" width="30" height="30" />
          <span>แบบทดสอบพนักงาน{company && <small>{company}</small>}</span>
        </div>
        {me?.role !== 'grader' && <p className="side-pulse" title="ระบบส่งแบบทดสอบให้อัตโนมัติทุกวัน"><i aria-hidden /><span>ระบบอัตโนมัติ<br />ส่ง 09:00 · เตือน 17:00</span></p>}
        <Nav isOn={isOn} go={go} pendingGrading={pendingGrading} pendingEval={pendingEval} isAdmin={['admin', 'hr', 'coo', 'ceo'].includes(me?.role)} grader={me?.role === 'grader'} />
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
      {pending && <div className="navbar-progress" aria-hidden="true" />}
      <main className="main" aria-busy={pending ? true : undefined}>{children}</main>
      <nav className="tabbar" aria-label="เมนูหลัก">
        {tabs.map(([href, label, icon, n]) => {
          const on = isOn(href);
          return (
            <Link key={href} href={href} onClick={go(href)} className={on ? 'on' : ''} aria-current={on ? 'page' : undefined}>
              <span className="tb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{I[icon]}</svg></span>
              {label}
              {n > 0 && <span className="tb-badge">{n > 99 ? '99+' : n}</span>}
            </Link>
          );
        })}
        <button type="button" onClick={() => setOpen(true)} className={open ? 'on' : ''}>
          <span className="tb-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></svg></span>
          เมนู
        </button>
      </nav>
    </div>
  );
}
