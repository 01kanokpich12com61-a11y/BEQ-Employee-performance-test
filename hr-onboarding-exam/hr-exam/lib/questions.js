import { q } from './db';

const LETTERS = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, 'ก': 0, 'ข': 1, 'ค': 2, 'ง': 3, 'จ': 4, 'ฉ': 5 };

/** Validate one question. Accepts API shape or import row (Thai/English headers). */
export function cleanQuestion(src) {
  const get = (...keys) => {
    for (const k of keys) if (src[k] !== undefined && src[k] !== null && String(src[k]).trim() !== '') return src[k];
    return null;
  };
  let type = String(get('qtype', 'type', 'ประเภท') || 'mc').trim().toLowerCase();
  if (['อัตนัย', 'essay', 'เขียน', 'e'].includes(type)) type = 'essay';
  else if (['ปรนัย', 'mc', 'เลือกตอบ', 'choice', 'm'].includes(type)) type = 'mc';
  else return { error: `ประเภทข้อสอบไม่ถูกต้อง (${type}) ใช้ "ปรนัย" หรือ "อัตนัย"` };

  const body = get('body', 'question', 'คำถาม', 'โจทย์');
  if (!body) return { error: 'ไม่มีคำถาม' };
  const ptsRaw = get('points', 'คะแนน');
  const points = ptsRaw === null ? (type === 'essay' ? 5 : 1) : Number(ptsRaw);
  if (!Number.isFinite(points) || points <= 0 || points > 1000) return { error: 'คะแนนต้องเป็นตัวเลขมากกว่า 0' };

  if (type === 'essay') {
    return { data: { qtype: 'essay', body: String(body).trim(), choices: null, correct_index: null, points, guideline: get('guideline', 'แนวคำตอบ', 'เกณฑ์ตรวจ') } };
  }

  let choices = Array.isArray(src.choices) ? src.choices : null;
  if (!choices) {
    choices = [];
    for (const k of ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ']) {
      const v = get(`ตัวเลือก${k}`, `ตัวเลือก ${k}`, k);
      if (v !== null) choices.push(v);
    }
    if (!choices.length) {
      for (const k of ['a', 'b', 'c', 'd', 'e', 'f']) {
        const v = get(`choice_${k}`, k.toUpperCase(), k);
        if (v !== null) choices.push(v);
      }
    }
  }
  choices = choices.map((c) => String(c ?? '').trim()).filter(Boolean);
  if (choices.length < 2) return { error: 'ข้อปรนัยต้องมีตัวเลือกอย่างน้อย 2 ตัวเลือก' };
  if (choices.length > 6) return { error: 'ตัวเลือกได้สูงสุด 6 ตัวเลือก' };

  let ci = src.correct_index;
  if (ci === undefined || ci === null || ci === '') {
    const ans = get('answer', 'คำตอบ', 'เฉลย', 'correct');
    if (ans === null) return { error: 'ไม่มีเฉลย' };
    const a = String(ans).trim().toLowerCase();
    if (a in LETTERS) ci = LETTERS[a];
    else if (/^\d+$/.test(a)) ci = Number(a) - 1;
    else ci = choices.findIndex((c) => c.toLowerCase() === a);
  }
  ci = Number(ci);
  if (!Number.isInteger(ci) || ci < 0 || ci >= choices.length) return { error: 'เฉลยไม่ตรงกับตัวเลือกที่มี' };
  return { data: { qtype: 'mc', body: String(body).trim(), choices, correct_index: ci, points, guideline: null } };
}

export async function insertQuestion(examId, d) {
  return q(
    `INSERT INTO questions (exam_id, qtype, body, choices, correct_index, points, guideline)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [examId, d.qtype, d.body, d.choices ? JSON.stringify(d.choices) : null, d.correct_index, d.points, d.guideline ? String(d.guideline) : null]
  );
}
