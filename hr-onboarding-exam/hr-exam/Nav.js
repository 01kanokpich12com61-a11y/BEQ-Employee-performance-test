'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  ['/admin', 'ภาพรวม', '📊'],
  ['/admin/employees', 'พนักงาน', '👥'],
  ['/admin/exams', 'คลังข้อสอบ', '📚'],
  ['/admin/assignments', 'การส่งแบบทดสอบ', '📨'],
  ['/admin/grading', 'ตรวจข้อสอบ', '✍️'],
  ['/admin/settings', 'ตั้งค่า / LINE', '⚙️'],
];

export default function Nav({ pendingGrading = 0 }) {
  const path = usePathname();
  return (
    <nav>
      {ITEMS.map(([href, label, icon]) => {
        const on = href === '/admin' ? path === '/admin' : path.startsWith(href);
        return (
          <Link key={href} href={href} className={on ? 'active' : ''}>
            <span aria-hidden>{icon}</span> {label}
            {href === '/admin/grading' && pendingGrading > 0 && <span className="badge">{pendingGrading}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
