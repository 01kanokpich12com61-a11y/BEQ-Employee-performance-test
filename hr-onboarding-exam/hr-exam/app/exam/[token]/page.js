import { loadByToken } from '@/lib/exam';
import { graderLabel } from '@/lib/graders';
import { getSetting, q } from '@/lib/db';
import { thDate, thDateTime, bkkToday } from '@/lib/util';
import { getCalendar, stopStateByDate, daysBetween, examsForEmployee, ACTIVE_EXAMS_SQL, forEmployee } from '@/lib/schedule';
import ExamClient from './ExamClient';
import EvalFlowBox from '@/components/EvalFlowBox';
import { isEvalStage } from '@/lib/evaluation';
import { stageLabel, isPeriodic } from '@/lib/stage';
const unitLabel = (x) => (x.milestone_day >= 360 ? stageLabel(x.milestone_day) : `${x.milestone_day} ${x.count_mode === 'work' ? 'วันทำงาน' : 'วัน'}`);

export const dynamic = 'force-dynamic';
export const metadata = { title: 'แบบทดสอบพนักงาน', robots: { index: false, follow: false } };

const sv = (d) => <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
const ICONS = {
  search: sv(<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></>),
  stop: sv(<><circle cx="12" cy="12" r="8.5" /><path d="M6 6l12 12" /></>),
  check: sv(<path d="M5 12.5l4.5 4.5L19 7.5" />),
};

function Card({ icon, title, children }) {
  return (
    <div className="ex-page">
      <div className="ex-sheet center">
        <div className="ex-emoji" aria-hidden="true">{ICONS[icon] || icon}</div>
        <h1 className="ex-h1">{title}</h1>
        <div className="ex-lead">{children}</div>
      </div>
    </div>
  );
}

export default async function ExamPage({ params }) {
  const { token } = await params;
  const data = /^[A-Za-z0-9_-]{16,40}$/.test(token) ? await loadByToken(token) : null;
  if (!data) return <Card icon="search" title="ไม่พบแบบทดสอบนี้">ลิงก์อาจพิมพ์ไม่ครบหรือถูกยกเลิกไปแล้ว ขอลิงก์ใหม่ได้ที่ฝ่าย HR</Card>;
  const { a, questions } = data;
  const who = await graderLabel(a.exam_id);
  if (a.status === 'expired') return <Card icon="stop" title="แบบทดสอบนี้ถูกยกเลิกแล้ว">ถ้ายังต้องทำแบบทดสอบชุดนี้ ติดต่อฝ่าย HR เพื่อขอลิงก์ใหม่</Card>;
  if (a.status === 'submitted' || a.status === 'graded') {
    return (
      <Card icon="check" title="ส่งคำตอบแล้ว">
        <p>{a.title}</p>
        <p>ส่งเมื่อ {thDateTime(a.submitted_at)}</p>
        <p>{who} จะตรวจและแจ้งผลให้ทราบภายหลัง</p>
        {isEvalStage(a.milestone_day) && <EvalFlowBox token={token} />}
      </Card>
    );
  }

  const [company, allExams, mine, emp, cal] = await Promise.all([
    getSetting('company_name', ''),
    q(ACTIVE_EXAMS_SQL),
    q('SELECT exam_id, milestone_day, status, passed FROM assignments WHERE employee_id=$1', [a.employee_id]),
    q('SELECT start_date::text AS sd, department, is_head FROM employees WHERE id=$1', [a.employee_id]),
    getCalendar(),
  ]);
  const sd = emp[0].sd;
  const exams = examsForEmployee(allExams, emp[0].department, mine, emp[0].is_head);
  const todayIso = bkkToday();
  const diff = daysBetween(sd, todayIso);
  const today = diff < 0 ? diff : diff + 1;
  const byExam = Object.fromEntries(mine.map((m) => [`${m.exam_id}:${m.milestone_day}`, m]));
  const stops = exams.filter((x) => x.milestone_day < 360).map((x) => ({
    day: x.milestone_day,
    unit: x.count_mode === 'work' ? 'วันทำงาน' : 'วัน',
    state: x.id === a.exam_id && x.milestone_day === a.milestone_day ? 'current' : forEmployee(stopStateByDate(byExam[`${x.id}:${x.milestone_day}`], cal.plan(sd, x), todayIso)),
  }));
  const mine1 = exams.find((x) => x.id === a.exam_id);
  const report = mine1 ? cal.plan(sd, mine1)?.report || null : null;
  return (
    <ExamClient
      token={token}
      journey={{ stops, today }}
      info={{
        evalStage: isEvalStage(a.milestone_day),
        company, title: a.title, unit: mine1?.count_mode === 'work' ? 'วันทำงาน' : 'วัน', label: mine1 ? unitLabel(mine1) : '', reportOn: report ? thDate(report) : null, reportTomorrow: report ? daysBetween(todayIso, report) === 1 : false, description: a.description, name: a.full_name, code: a.emp_code, milestone: a.milestone_day,
        due: thDate(a.due), dueToday: a.due === bkkToday(), overdue: a.due < bkkToday(), timeLimit: a.time_limit_min, startedAt: a.started_at ? new Date(a.started_at).toISOString() : null,
        grader: who,
        mcCount: questions.filter((x) => ['mc', 'match', 'select'].includes(x.type)).length, essayCount: questions.filter((x) => ['essay', 'draw'].includes(x.type)).length,
      }}
      questions={questions}
    />
  );
}
