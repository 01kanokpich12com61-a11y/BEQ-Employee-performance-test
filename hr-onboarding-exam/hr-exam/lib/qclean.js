/** Validate one question row (API shape or spreadsheet row with Thai/English headers). Pure: browser + server. */
import { parseSelect } from './qselect';

const MAX_IMG = 1_600_000; // ~1.2 MB picture as a data URL
function cleanImg(v) {
  if (!v) return null;
  const s = String(v);
  if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(s)) return { error: 'ไฟล์รูปไม่ถูกต้อง' };
  if (s.length > MAX_IMG) return { error: 'รูปใหญ่เกินไป (ไม่เกินประมาณ 1 MB)' };
  return s;
}
function cleanItem(x) {
  const t = String((x && typeof x === 'object' ? x.t : x) ?? '').trim();
  const img = x && typeof x === 'object' ? cleanImg(x.img) : null;
  if (img && img.error) return img;
  return img ? { t, img } : t;
}
const filled = (x) => (typeof x === 'string' ? !!x : !!(x && (x.t || x.img)));

/** Picture questions, matching, underline and drawing (API shape only; spreadsheets carry mc/essay). */
function cleanRich(src, type, body, points) {
  const media = cleanImg(src.media?.img);
  if (media && media.error) return media;
  const base = { body, points, media: media ? { img: media } : null, guideline: src.guideline ? String(src.guideline) : null };
  if (type === 'match') {
    const pairs = [];
    for (const p of src.extra?.pairs || []) {
      const l = cleanItem(p.l), r = cleanItem(p.r);
      if (l?.error || r?.error) return l?.error ? l : r;
      if (filled(l) && filled(r)) pairs.push({ l, r });
    }
    if (pairs.length < 2) return { error: 'จับคู่ต้องมีอย่างน้อย 2 คู่ที่กรอกครบทั้งสองฝั่ง' };
    if (pairs.length > 10) return { error: 'จับคู่ได้สูงสุด 10 คู่' };
    return { data: { ...base, qtype: 'match', choices: null, correct_index: null, extra: { pairs } } };
  }
  if (type === 'select') {
    const text = String(src.extra?.text || '').trim();
    const segs = parseSelect(text);
    if (!segs.some((s) => s.sel)) return { error: 'ใส่คำที่ให้เลือกในวงเล็บ [ ] อย่างน้อย 1 คำ' };
    if (!segs.some((s) => s.ok)) return { error: 'ทำเครื่องหมายคำที่ถูกด้วย [*คำ*] อย่างน้อย 1 คำ' };
    return { data: { ...base, qtype: 'select', choices: null, correct_index: null, extra: { text } } };
  }
  if (type === 'draw') return { data: { ...base, qtype: 'draw', choices: null, correct_index: null, extra: null } };
  return null;
}
const LETTERS = { a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, 'ก': 0, 'ข': 1, 'ค': 2, 'ง': 3, 'จ': 4, 'ฉ': 5 };

/** Validate one question. Accepts API shape or import row (Thai/English headers). */
/** opts.allowNoAnswer: keep a multiple-choice question without an answer ("รอเฉลย"); it is not drawn until HR sets one. */
export function cleanQuestion(src, opts = {}) {
  const get = (...keys) => {
    for (const k of keys) if (src[k] !== undefined && src[k] !== null && String(src[k]).trim() !== '') return src[k];
    return null;
  };
  let type = String(get('qtype', 'type', 'ประเภท') || 'mc').trim().toLowerCase();
  if (['อัตนัย', 'essay', 'เขียน', 'e'].includes(type)) type = 'essay';
  else if (['ปรนัย', 'mc', 'เลือกตอบ', 'choice', 'm'].includes(type)) type = 'mc';
  else if (['จับคู่', 'จับคู่โยงเส้น', 'โยงเส้น', 'matching'].includes(type)) type = 'match';
  else if (['ขีดเส้นใต้', 'ขีดเส้นใต้คำ', 'เลือกคำ', 'underline'].includes(type)) type = 'select';
  else if (['วาด', 'วง', 'วาด/วง', 'วาด / วง', 'วาดบนรูป', 'วงบนรูป', 'drawing'].includes(type)) type = 'draw';
  else if (!['match', 'select', 'draw'].includes(type)) return { error: `ประเภทข้อสอบไม่ถูกต้อง (${type}) ใช้ "ปรนัย", "อัตนัย", "จับคู่", "ขีดเส้นใต้" หรือ "วาด"` };

  const body = get('body', 'question', 'คำถาม', 'โจทย์');
  if (!body) return { error: 'ไม่มีคำถาม' };
  const ptsRaw = get('points', 'คะแนน');
  const points = ptsRaw === null ? (type === 'essay' || type === 'draw' ? 5 : 1) : Number(ptsRaw);
  if (!Number.isFinite(points) || points <= 0 || points > 1000) return { error: 'คะแนนต้องเป็นตัวเลขมากกว่า 0' };
  if (['match', 'select', 'draw'].includes(type)) return cleanRich(src, type, String(body).trim(), points);
  const media = cleanImg(src.media?.img);
  if (media && media.error) return media;

  if (type === 'essay') {
    return { data: { qtype: 'essay', body: String(body).trim(), choices: null, correct_index: null, points, guideline: get('guideline', 'แนวคำตอบ', 'เกณฑ์ตรวจ'), media: media ? { img: media } : null, extra: null } };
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
  // A choice is text, or a picture { t, img } ("เลือกรูปภาพ").
  const cleaned = [];
  for (const c of choices) {
    const v = cleanItem(c);
    if (v && v.error) return v;
    if (filled(v)) cleaned.push(v);
  }
  choices = cleaned;
  if (choices.length < 2) return { error: 'ข้อปรนัยต้องมีตัวเลือกอย่างน้อย 2 ตัวเลือก' };
  if (choices.length > 6) return { error: 'ตัวเลือกได้สูงสุด 6 ตัวเลือก' };

  let ci = src.correct_index;
  if (ci === undefined || ci === null || ci === '') {
    const ans = get('answer', 'คำตอบ', 'เฉลย', 'correct');
    if (ans === null || String(ans).trim() === '') {
      if (opts.allowNoAnswer) return { data: { qtype: 'mc', body: String(body).trim(), choices, correct_index: null, points, guideline: null, media: media ? { img: media } : null, extra: null } };
      return { error: 'ไม่มีเฉลย' };
    }
    const a = String(ans).trim().toLowerCase();
    if (a in LETTERS) ci = LETTERS[a];
    else if (/^\d+$/.test(a)) ci = Number(a) - 1;
    else ci = choices.findIndex((c) => typeof c === 'string' && c.toLowerCase() === a);
  }
  ci = Number(ci);
  if (!Number.isInteger(ci) || ci < 0 || ci >= choices.length) return { error: 'เฉลยไม่ตรงกับตัวเลือกที่มี' };
  return { data: { qtype: 'mc', body: String(body).trim(), choices, correct_index: ci, points, guideline: null, media: media ? { img: media } : null, extra: null } };
}

