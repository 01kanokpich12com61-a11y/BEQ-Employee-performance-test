'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export const I = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.4 3.3-5.5 6.5-5.5s5.9 2.1 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.6 3.5 5.2" /></>,
  book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" /></>,
  send: <path d="M21 3 3 10.5l7 2.5 2.5 7zM10 13l11-10" />,
  check: <><path d="M9 11.5 11.5 14 16 9" /><rect x="3.5" y="3.5" width="17" height="17" rx="4" /></>,
  chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>,
  cal: <><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M10.8 12.2 20 3M16 7l3 3M14 9l2 2" /></>,
  sign: <><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4V3h6v1M9 12.5l2 2 4-4.5M9 17.5h6" /></>,
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
};

const ITEMS = [
  ['/admin', 'ภาพรวม', 'home'],
  ['/admin/employees', 'พนักงาน', 'users'],
  ['/admin/exams', 'คลังข้อสอบ', 'book'],
  ['/admin/assignments', 'การส่งแบบทดสอบ', 'send'],
  ['/admin/grading', 'ตรวจข้อสอบ', 'check'],
  ['/admin/review', 'ประเมินพนักงาน', 'sign'],
  ['/admin/reports', 'รายงานผู้บริหาร', 'chart'],
  ['/admin/eval-form', 'แบบฟอร์มประเมิน', 'doc'],
  ['/admin/holidays', 'วันหยุด', 'cal'],
  ['/admin/settings', 'ตั้งค่า / LINE', 'gear'],
];

const GROUPS = [
  ['งานประจำวัน', ['/admin', '/admin/grading', '/admin/review', '/admin/assignments']],
  ['ข้อมูล', ['/admin/employees', '/admin/exams', '/admin/reports']],
  ['ตั้งค่า', ['/admin/eval-form', '/admin/holidays', '/admin/settings', '/admin/users']],
];

export default function Nav({ isOn, go, pendingGrading = 0, pendingEval = 0, isAdmin = false, grader = false }) {
  const path = usePathname();
  const all = grader ? ITEMS.filter(([h]) => h === '/admin/grading' || h === '/admin/review') : [...ITEMS, ...(isAdmin ? [['/admin/users', 'ผู้ใช้หลังบ้าน', 'key']] : [])];
  const byHref = Object.fromEntries(all.map((x) => [x[0], x]));
  const link = ([href, label, icon]) => {
    const on = isOn ? isOn(href) : href === '/admin' ? path === '/admin' : path.startsWith(href);
    return (
      <Link key={href} href={href} onClick={go ? go(href) : undefined} className={on ? 'active' : ''} aria-current={on ? 'page' : undefined}>
        <svg className="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{I[icon]}</svg>
        {label}
        {href === '/admin/grading' && pendingGrading > 0 && <span className="badge">{pendingGrading}</span>}
        {href === '/admin/review' && pendingEval > 0 && <span className="badge">{pendingEval}</span>}
      </Link>
    );
  };
  if (grader) return <nav>{all.map(link)}</nav>;
  return (
    <nav>
      {GROUPS.map(([title, hrefs]) => {
        const items = hrefs.map((h) => byHref[h]).filter(Boolean);
        return items.length ? <div key={title} className="nav-grp"><div className="nav-gt">{title}</div>{items.map(link)}</div> : null;
      })}
    </nav>
  );
}
