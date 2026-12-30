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
  clock: sv(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>),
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
  const { a, questions, window: win } = data;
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

  // exam window set by HR: not open yet / already closed (someone part-way through still gets their answers sent)
  const now = Date.now();
  const at = (d) => `${thDate(new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10))} เวลา ${new Date(d.getTime() + 7 * 3600e3).toISOString().slice(11, 16)} น.`;
  if (win.opens && now < win.opens.getTime() && !a.started_at) {
    return <Card icon="clock" title="ยังไม่ถึงเวลาสอบ"><p>{a.title}</p><p>เริ่มทำได้ <b>{at(win.opens)}</b>{win.closes ? <> ถึง {at(win.closes)}</> : null}</p><p>เปิดลิงก์นี้อีกครั้งเมื่อถึงเวลา</p></Card>;
  }
  if (win.closes && now > win.closes.getTime() && !a.started_at) {
    return <Card icon="stop" title="หมดเวลาสอบแล้ว"><p>{a.title}</p><p>ปิดรับคำตอบเมื่อ {at(win.closes)}</p><p>ติดต่อฝ่าย HR ถ้าต้องการขอเวลาเพิ่ม</p></Card>;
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
        due: thDate(a.due) + (a.close_time ? ` เวลา ${a.close_time} น.` : ''), dueToday: a.due === bkkToday(), overdue: a.due < bkkToday(), timeLimit: a.time_limit_min, closesAt: win.closes ? win.closes.toISOString() : null, startedAt: a.started_at ? new Date(a.started_at).toISOString() : null,
        grader: who,
        mcCount: questions.filter((x) => ['mc', 'match', 'select'].includes(x.type)).length, essayCount: questions.filter((x) => ['essay', 'draw'].includes(x.type)).length,
      }}
      questions={questions}
    />
  );
}
