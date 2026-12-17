import { loadByToken } from '@/lib/exam';
import { getSetting } from '@/lib/db';
import { thDate, thDateTime } from '@/lib/util';
import ExamClient from './ExamClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'แบบทดสอบพนักงาน', robots: { index: false, follow: false } };

function Card({ icon, title, children }) {
  return (
    <div className="ex-page">
      <div className="ex-intro center">
        <div style={{ fontSize: 52, lineHeight: 1 }}>{icon}</div>
        <h1 className="ex-title" style={{ marginTop: 14 }}>{title}</h1>
        <div className="muted">{children}</div>
      </div>
    </div>
  );
}

export default async function ExamPage({ params }) {
  const { token } = await params;
  const data = /^[A-Za-z0-9_-]{16,40}$/.test(token) ? await loadByToken(token) : null;
  if (!data) return <Card icon="🔍" title="ไม่พบแบบทดสอบ">ลิงก์อาจไม่ถูกต้องหรือหมดอายุ กรุณาติดต่อฝ่าย HR</Card>;
  const { a, questions } = data;
  if (a.status === 'expired') return <Card icon="⛔" title="แบบทดสอบนี้ถูกยกเลิกแล้ว">กรุณาติดต่อฝ่าย HR หากต้องการทำแบบทดสอบ</Card>;
  if (a.status === 'submitted' || a.status === 'graded') {
    return (
      <Card icon="✅" title="ส่งคำตอบเรียบร้อยแล้ว">
        {a.title}<br />ส่งเมื่อ {thDateTime(a.submitted_at)}<br />
        {a.status === 'submitted' ? 'ฝ่าย HR กำลังตรวจข้ออัตนัย' : 'ตรวจเรียบร้อยแล้ว'} · ขอบคุณครับ/ค่ะ
      </Card>
    );
  }
  const company = await getSetting('company_name', '');
  return (
    <ExamClient
      token={token}
      info={{
        company, title: a.title, description: a.description, name: a.full_name, code: a.emp_code, milestone: a.milestone_day,
        due: thDate(a.due), timeLimit: a.time_limit_min, startedAt: a.started_at ? new Date(a.started_at).toISOString() : null,
        mcCount: questions.filter((x) => x.type === 'mc').length, essayCount: questions.filter((x) => x.type === 'essay').length,
      }}
      questions={questions}
    />
  );
}
