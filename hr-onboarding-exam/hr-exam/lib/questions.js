import { q } from './db';

export { cleanQuestion } from './qclean';

export async function insertQuestion(examId, d) {
  return q(
    `INSERT INTO questions (exam_id, qtype, body, choices, correct_index, points, guideline, media, extra)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [examId, d.qtype, d.body, d.choices ? JSON.stringify(d.choices) : null, d.correct_index, d.points, d.guideline ? String(d.guideline) : null,
     d.media ? JSON.stringify(d.media) : null, d.extra ? JSON.stringify(d.extra) : null]
  );
}
