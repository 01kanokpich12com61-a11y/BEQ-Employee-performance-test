// Choices that point at other choices ("ข้อ ก ง ถูก", "ถูกทุกข้อ", "ก และ ข") only make sense in their written order.
const L = '[กขคงจฉ]';
const REFS = [
  new RegExp(`ข้อ\\s*${L}(?![ก-๙])`),
  new RegExp(`(?:^|\\s)${L}\\s*(?:,|และ|หรือ|กับ|\\+|&)\\s*${L}(?![ก-๙])`),
  new RegExp(`(?:^|\\s)${L}\\s+${L}(?:\\s|$)`),
  /ถูกทุกข้อ|ผิดทุกข้อ|ทุกข้อ(?:ที่กล่าว)?|ถูกทั้งหมด|ผิดทั้งหมด|ไม่มีข้อ|ไม่มีข้อใด|ข้างต้น|ทั้งหมดที่กล่าว|ทั้งหมดนี้/,
  /all of the above|none of the above|both [a-f] and [a-f]|[a-f] and [a-f] only/i,
];
const textOf = (c) => (c && typeof c === 'object' ? c.t || '' : String(c ?? ''));
export const refersToChoices = (choices) => (choices || []).some((c) => REFS.some((r) => r.test(textOf(c).trim())));
/** true: keep this question's choices as written (set by HR, or detected) */
export const keepChoiceOrder = (x) => !!x && x.qtype === 'mc' && (x.fixed_choices || refersToChoices(x.choices));
