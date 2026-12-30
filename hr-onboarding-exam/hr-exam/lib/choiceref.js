// Choices that point at other choices only make sense in their written order.
//  · letter references ("ข้อ ก ง ถูก", "ก และ ข", "ค ง") or a question that names letters ("ระหว่าง ก กับ ค")
//    → the whole choice list stays as written
//  · "ถูกทุกข้อ / ไม่มีข้อใดถูก / ทั้งหมดที่กล่าวมา" alone → those stay where they are (usually last),
//    the other choices still shuffle around them
const L = '[กขคงจฉ]';
const LETTER = [
  new RegExp(`ข้อ\\s*${L}(?![ก-๙])`),
  new RegExp(`(?:^|\\s)${L}\\s*(?:,|และ|หรือ|กับ|\\+|&)\\s*${L}(?![ก-๙])`),
  new RegExp(`(?:^|\\s)${L}\\s+${L}(?:\\s|$)`),
  new RegExp(`ตัวเลือก(?:ที่)?\\s*${L}(?![ก-๙])`),
  /\b(?:both|either|neither)\s+[a-f]\s+(?:and|or|nor)\s+[a-f]\b|\b[a-f]\s+and\s+[a-f]\s+only\b|\b(?:option|choice)\s+[a-f]\b/i,
];
const ALL = /ถูกทุกข้อ|ผิดทุกข้อ|ทุกข้อ(?:ที่กล่าว\S*)?(?:ถูก|ผิด)?$|ถูกทั้งหมด|ผิดทั้งหมด|ไม่มีข้อ(?:ใด)?(?:ถูก|ผิด)?|ข้างต้น|ทั้งหมดที่กล่าว|ทั้งหมดนี้|ไม่มีคำตอบที่ถูก|all of the above|none of the above|all of these|none of these/i;
const textOf = (c) => (c && typeof c === 'object' ? c.t || '' : String(c ?? ''));
const letterRef = (t) => LETTER.some((r) => r.test(String(t || '').trim()));

/** Any choice (or the question itself) that names other choices by letter. */
export const refersToChoices = (choices, body) => (choices || []).some((c) => letterRef(textOf(c)) || ALL.test(textOf(c).trim())) || letterRef(body);

/**
 * How one multiple-choice question's choices may be shuffled:
 * 'fixed' (keep all), 'anchor' (keep the all/none-of-the-above ones, shuffle the rest) or 'shuffle'.
 * referenced: another question points at this one (it may quote these letters).
 */
export function choiceMode(x, referenced = false) {
  if (!x || x.qtype !== 'mc') return 'shuffle';
  if (x.fixed_choices || referenced) return 'fixed';
  const cs = (x.choices || []).map((c) => textOf(c).trim());
  if (cs.some(letterRef) || letterRef(x.body)) return 'fixed';
  if (cs.some((t) => ALL.test(t))) return 'anchor';
  return 'shuffle';
}

/** true: keep this question's choices in written order (set by HR, or detected) */
export const keepChoiceOrder = (x, referenced = false) => choiceMode(x, referenced) === 'fixed';

const shuffleArr = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/** The order to show the choices in: an array of original indexes. */
export function choicePerm(x, referenced = false) {
  const n = (x.choices || []).length;
  const ident = [...Array(n).keys()];
  const mode = choiceMode(x, referenced);
  if (mode === 'fixed') return ident;
  if (mode === 'shuffle') return shuffleArr(ident);
  // anchor: all/none-of-the-above keep their place, the others shuffle among the remaining places
  const stay = new Set(ident.filter((i) => ALL.test(textOf(x.choices[i]).trim())));
  const free = ident.filter((i) => !stay.has(i));
  const mixed = shuffleArr(free);
  let k = 0;
  return ident.map((i) => (stay.has(i) ? i : mixed[k++]));
}

/** Label for HR: why this question's choices do not (all) shuffle, or '' when they do. */
export function choiceNote(x, referenced = false) {
  const m = choiceMode(x, referenced);
  if (m === 'shuffle') return '';
  if (x.fixed_choices) return 'ตัวเลือกไม่สลับ';
  if (m === 'anchor') return 'ตัวเลือก "ถูกทุกข้อ / ไม่มีข้อใดถูก" อยู่ที่เดิม · ตัวเลือกอื่นสลับ';
  if (referenced) return 'ตัวเลือกไม่สลับ (ข้ออื่นอ้างถึงข้อนี้)';
  return 'ตัวเลือกไม่สลับ (อัตโนมัติ)';
}
