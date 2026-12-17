import { loadByToken } from '@/lib/exam';
import { getSetting, q } from '@/lib/db';
import { thDate, thDateTime, bkkToday } from '@/lib/util';
import { stopState } from '@/components/Journey';
import ExamClient from './ExamClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'แบบทดสอบพนักงาน', robots: { index: false, follow: false } };

function Card({ icon, title, children }) {
  return (
    <div className="ex-page">
      <div className="ex-sheet center">
        <div className="ex-emoji">{icon}</div>
        <h1 className="ex-h1">{title}</h1>
        <div className="ex-lead">{children}</div>
      </div>
    </div>
  );
}

export default async function ExamPage({ params }) {
  const { token } = await params;
  const data = /^[A-Za-z0-9_-]{16,40}$/.test(token) ? await loadByToken(token) : null;
  if (!data) return <Card icon="🔍" title="ไม่พบแบบทดสอบนี้">ลิงก์อาจพิมพ์ไม่ครบหรือถูกยกเลิกไปแล้ว ขอลิงก์ใหม่ได้ที่ฝ่าย HR</Card>;
  const { a, questions } = data;
  if (a.status === 'expired') return <Card icon="⛔" title="แบบทดสอบนี้ถูกยกเลิกแล้ว">ถ้ายังต้องทำแบบทดสอบชุดนี้ ติดต่อฝ่าย HR เพื่อขอลิงก์ใหม่</Card>;
  if (a.status === 'submitted' || a.status === 'graded') {
    return (
      <Card icon="✅" title="ส่งคำตอบแล้ว">
        <p>{a.title}</p>
        <p>ส่งเมื่อ {thDateTime(a.submitted_at)}</p>
        <p>{a.status === 'submitted' ? 'ฝ่าย HR กำลังตรวจข้อเขียนของคุณ' : 'ฝ่าย HR ตรวจเรียบร้อยแล้ว'}</p>
      </Card>
    );
  }

  const [company, exams, mine, daysRow] = await Promise.all([
    getSetting('company_name', ''),
    q('SELECT id, milestone_day FROM exams WHERE active ORDER BY milestone_day'),
    q('SELECT exam_id, status, passed FROM assignments WHERE employee_id=$1', [a.employee_id]),
    q(`SELECT ((now() AT TIME ZONE 'Asia/Bangkok')::date - start_date) d FROM employees WHERE id=$1`, [a.employee_id]),
  ]);
  const today = Number(daysRow[0]?.d || 0);
  const byExam = Object.fromEntries(mine.map((m) => [m.exam_id, m]));
  const stops = exams.map((x) => ({
    day: x.milestone_day,
    state: x.id === a.exam_id ? 'current' : stopState(byExam[x.id], x.milestone_day, today),
  }));

  return (
    <ExamClient
      token={token}
      journey={{ stops, today }}
      info={{
        company, title: a.title, description: a.description, name: a.full_name, code: a.emp_code, milestone: a.milestone_day,
        due: thDate(a.due), dueToday: a.due === bkkToday(), overdue: a.due < bkkToday(), timeLimit: a.time_limit_min, startedAt: a.started_at ? new Date(a.started_at).toISOString() : null,
        mcCount: questions.filter((x) => x.type === 'mc').length, essayCount: questions.filter((x) => x.type === 'essay').length,
      }}
      questions={questions}
    />
  );
}
