import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import ExamClient from './ExamClient';

export const dynamic = 'force-dynamic';

export default async function ExamPage({ params }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const exam = await one('SELECT * FROM exams WHERE id=$1', [id]);
  if (!exam) notFound();
  const questions = await q(
    `SELECT qq.*, (SELECT count(*)::int FROM answers an WHERE an.question_id=qq.id) answered,
            (SELECT count(*)::int FROM answers an WHERE an.question_id=qq.id AND an.is_correct) correct
       FROM questions qq WHERE exam_id=$1 ORDER BY qq.active DESC, qq.qtype, qq.id`,
    [id]
  );
  const hol = await q('SELECT d::text AS d FROM holidays');
  const dept = exam.department ? await one('SELECT id, name FROM departments WHERE name=$1', [exam.department]) : null;
  return <ExamClient exam={exam} dept={dept} holidays={hol.map((h) => h.d)} questions={questions.map((x) => ({ ...x, points: Number(x.points) }))} />;
}
