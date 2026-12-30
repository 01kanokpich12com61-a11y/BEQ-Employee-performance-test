// Questions that refer to other questions ("จากข้อ 12", "ข้อ 13–15 ใช้ข้อมูลต่อไปนี้", "คำตอบในข้อที่ 2").
// Each paper shuffles the questions, so a linked reference is shown with the number that question has on that
// paper, and linked questions move together as one block.

// "ข้อ" also means a clause of a rule ("ระเบียบ ข้อ 5"); these words right before it mean it is not a question.
// A word or two may sit between them ("ระเบียบบริษัท ข้อ 5", "ประกาศฉบับที่ 3 ข้อ 2").
const NOT_Q = /(ระเบียบ|มาตรา|กฎ|ประกาศ|สัญญา|นโยบาย|คู่มือ|ข้อบังคับ|พ\.ร\.บ|พรบ|หมวด|วรรค|SOP|ISO|ข้อกำหนด|เงื่อนไข|มาตรฐาน|กฎหมาย|คำสั่ง)(?:(?!ข้อ)[^\n]){0,20}$/i;

const RANGE = /ข้อ(?:ที่)?\s*(\d{1,3})\s*(?:-|–|—|ถึง|ถึงข้อ|ถึง\s*ข้อ)\s*(\d{1,3})(?!\d)/g;
const SINGLE = /ข้อ(?:ที่)?\s*(\d{1,3})(?!\d)/g;

const textOf = (c) => (c && typeof c === 'object' ? c.t || '' : String(c ?? ''));

/** Question numbers a text points at, as written: [{ n, at }] (ranges expanded). */
export function findRefs(text) {
  const s = String(text || '');
  const out = [];
  const taken = [];
  for (const m of s.matchAll(RANGE)) {
    if (NOT_Q.test(s.slice(Math.max(0, m.index - 24), m.index))) continue;
    const a = Number(m[1]), b = Number(m[2]);
    if (a > 0 && b >= a && b - a <= 30) { for (let n = a; n <= b; n++) out.push(n); taken.push([m.index, m.index + m[0].length]); }
  }
  for (const m of s.matchAll(SINGLE)) {
    if (taken.some(([x, y]) => m.index >= x && m.index < y)) continue;
    if (NOT_Q.test(s.slice(Math.max(0, m.index - 24), m.index))) continue;
    const n = Number(m[1]);
    if (n > 0) out.push(n);
  }
  return [...new Set(out)];
}

/** Every text of a question that may hold a reference: the question and its choices. */
const textsOf = (x) => [x.body, ...((x.choices || []).map(textOf)), x.guideline].filter(Boolean);

/**
 * Suggested links for a set's active questions in bank order (array index + 1 = bank number):
 * { [questionId]: [{ id, n }] } where n is the number written in the text.
 */
export function suggestLinks(qs) {
  const byNo = Object.fromEntries(qs.map((x, i) => [i + 1, x.id]));
  const out = {};
  qs.forEach((x, i) => {
    if (x.refs_off) return;
    const ns = [...new Set(textsOf(x).flatMap(findRefs))].filter((n) => n !== i + 1 && byNo[n]);
    if (ns.length) out[x.id] = ns.map((n) => ({ id: byNo[n], n }));
  });
  return out;
}

/**
 * Show a linked reference with the number that question has on this paper:
 * "จากข้อ 12" → "จากข้อ 5", "ข้อ 13–15" → "ข้อ 7–9" (a group stays consecutive and in order).
 */
export function renumber(text, refs, shownNo) {
  if (!text || !refs?.length) return text;
  const map = Object.fromEntries(refs.filter((r) => shownNo[r.id]).map((r) => [r.n, shownNo[r.id]]));
  if (!Object.keys(map).length) return text;
  const s = String(text);
  let out = s.replace(RANGE, (m, a, b, off) => {
    if (NOT_Q.test(s.slice(Math.max(0, off - 24), off))) return m;
    const A = map[Number(a)], B = map[Number(b)];
    return A && B ? m.replace(new RegExp(`(\\D)${a}(\\D+)${b}$`), `$1${A}$2${B}`) : m;
  });
  // single numbers (ranges were already rewritten, so skip anything that now looks like one)
  out = out.replace(SINGLE, (m, n, off, whole) => {
    if (NOT_Q.test(whole.slice(Math.max(0, off - 24), off))) return m;
    const after = whole.slice(off + m.length, off + m.length + 4);
    if (/^\s*(?:-|–|—|ถึง)/.test(after)) return m; // part of a range left as written
    const v = map[Number(n)];
    return v ? m.replace(new RegExp(`${n}$`), String(v)) : m;
  });
  return out;
}

/**
 * Blocks of questions that must stay together: linked questions (either direction) form one block,
 * kept in bank order; every other question is a block of one.
 */
export function blocksOf(qs) {
  const ids = qs.map((x) => x.id);
  const parent = Object.fromEntries(ids.map((i) => [i, i]));
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const x of qs) for (const r of x.refs || []) if (parent[r.id] !== undefined) parent[find(x.id)] = find(r.id);
  const groups = {};
  for (const x of qs) (groups[find(x.id)] ||= []).push(x);
  return Object.values(groups).map((g) => g.sort((a, b) => a.id - b.id));
}

/** Question ids some other question points at (their choice letters may be quoted, so their choices stay put). */
export const referencedIds = (qs) => new Set(qs.flatMap((x) => (x.refs || []).map((r) => r.id)));
