import { requireFull } from '@/lib/auth';
import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import ExamClient from './ExamClient';
import GraderPicker from '@/components/GraderPicker';
import { graderChoices, namesOf, graderLabel } from '@/lib/graders';
import { loadPlans } from '@/lib/schedule';

export const dynamic = 'force-dynamic';

export default async function ExamPage({ params }) {
  await requireFull();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const exam = await one('SELECT *, exam_date::text AS exam_on, close_date::text AS close_on FROM exams WHERE id=$1', [id]);
  if (!exam) notFound();
  const questions = await q(
    `SELECT qq.*, (SELECT count(*)::int FROM answers an WHERE an.question_id=qq.id) answered,
            (SELECT count(*)::int FROM answers an WHERE an.question_id=qq.id AND an.is_correct) correct,
            (SELECT count(*)::int FROM answers an WHERE an.question_id=qq.id AND an.score IS NULL AND an.essay_text IS NULL) waiting
       FROM questions qq WHERE exam_id=$1 ORDER BY qq.active DESC, qq.id`,
    [id]
  );
  const hol = await q('SELECT d::text AS d FROM holidays');
  const dept = exam.department ? await one('SELECT id, name, graders FROM departments WHERE name=$1', [exam.department]) : null;
  const [choices, deptGraders] = await Promise.all([graderChoices(), namesOf(dept?.graders || [])]);
  let roster = null;
  if (exam.mode === 'hr') {
    // Everyone this round applies to, plus anyone who already has a recorded result.
    const plans = await loadPlans();
    const given = await q(`SELECT a.employee_id, a.total_score, a.max_score, a.passed, a.grader_note, e.full_name, e.emp_code, e.position
                             FROM assignments a JOIN employees e ON e.id=a.employee_id WHERE a.exam_id=$1`, [id]);
    const by = Object.fromEntries(given.map((g) => [g.employee_id, g]));
    const list = plans.rows.filter((r) => r.x.id === exam.id).map((r) => ({ id: r.e.id, full_name: r.e.full_name, emp_code: r.e.emp_code, position: r.e.position }));
    for (const g of given) if (!list.some((x) => x.id === g.employee_id)) list.push({ id: g.employee_id, full_name: g.full_name, emp_code: g.emp_code, position: g.position });
    roster = list.map((x) => ({ ...x, score: by[x.id] ? Number(by[x.id].total_score) : null, passed: by[x.id]?.passed ?? null, note: by[x.id]?.grader_note || '' }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'th'));
  }
  return (
    <>
      <ExamClient grader={await graderLabel(exam.id)} exam={{ ...exam, exam_date: exam.exam_on || null, close_date: exam.close_on || null, full_score: Number(exam.full_score) }} roster={roster} dept={dept ? { id: dept.id, name: dept.name } : null} holidays={hol.map((h) => h.d)} questions={questions.map((x) => ({ ...x, points: Number(x.points) }))} />
      {exam.mode !== 'hr' && (
        <GraderPicker url={`/api/admin/exams/${exam.id}`} value={exam.graders || []} choices={choices} inherit={deptGraders}
          title="ผู้ตรวจข้อเขียนชุดนี้"
          help="เลือกเฉพาะเมื่อชุดนี้ต้องให้คนอื่นตรวจแทนผู้ตรวจของแผนก เช่น ข้อสอบแนวจิตวิทยาให้ COO ตรวจ" />
      )}
    </>
  );
}
