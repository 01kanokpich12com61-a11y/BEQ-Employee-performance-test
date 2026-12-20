/**
 * Exam stages. Probation stages are stored as their day number (1, 7, 14 … 119).
 * Rounds for permanent staff (every 6 months from 1 year) are stored as an equivalent day number
 * so they sort after probation: 12 months = 365, 18 months = 548, 24 months = 730 …
 */
export const PERIODIC_FROM = 360;
export const isPeriodic = (d) => Number(d) >= PERIODIC_FROM && Number(d) < 100000;
export const monthsToDay = (mo) => Math.round((Number(mo) * 365) / 12);
export const dayToMonths = (d) => Math.round((Number(d) * 12) / 365);

/** Short label: "วันแรก", "7 วัน", "1 ปี", "1 ปี 6 เดือน". */
export function stageLabel(d) {
  d = Number(d);
  if (d === 1) return 'วันแรก';
  if (d >= 100000) { const y = Math.floor((d - 100000) / 10); return `ไตรมาส ${(d - 100000) % 10}/${y + 543}`; }
  if (!isPeriodic(d)) return `${d} วัน`;
  const mo = dayToMonths(d);
  const y = Math.floor(mo / 12), r = mo % 12;
  return `${y ? `${y} ปี` : ''}${y && r ? ' ' : ''}${r ? `${r} เดือน` : ''}`;
}

/** Name of the stage: "แบบทดสอบวันแรก", "ด่าน 7 วัน", "รอบประเมิน 1 ปี". */
export function stageName(d) {
  d = Number(d);
  if (d === 1) return 'แบบทดสอบวันแรก';
  if (d >= 100000) return `สอบ${stageLabel(d)}`;
  return isPeriodic(d) ? `รอบประเมิน ${stageLabel(d)}` : `ด่าน ${d} วัน`;
}

/** Probation stages every new department starts with. */
export const PROBATION = [
  { d: 1, title: 'แบบทดสอบวันแรก: ปฐมนิเทศ', mc: 10, es: 1, send: 0, auto: false },
  { d: 7, title: 'แบบทดสอบ 7 วัน', mc: 10, es: 1 },
  { d: 14, title: 'แบบทดสอบ 14 วัน', mc: 10, es: 1 },
  { d: 30, title: 'แบบทดสอบ 30 วัน', mc: 15, es: 2, send: 2, mode: 'month' },
  { d: 60, title: 'แบบทดสอบ 60 วัน', mc: 15, es: 2, send: 2, mode: 'month' },
  { d: 90, title: 'แบบทดสอบ 90 วัน', mc: 20, es: 2, send: 2, mode: 'month' },
  { d: 119, title: 'แบบทดสอบ 119 วัน: ประเมินก่อนผ่านทดลองงาน', mc: 20, es: 3 },
];

/** Calendar-quarter rounds (departments that test every quarter) are stored as 100000 + year*10 + quarter. */
export const QUARTER_BASE = 100000;
export const isQuarter = (d) => Number(d) >= QUARTER_BASE;
export const quarterDay = (year, q) => QUARTER_BASE + Number(year) * 10 + Number(q);
export const dayToQuarter = (d) => ({ year: Math.floor((Number(d) - QUARTER_BASE) / 10), q: (Number(d) - QUARTER_BASE) % 10 });

/** Question types. "auto" ones are graded by the system, the rest by HR. */
export const QTYPES = {
  mc: { label: 'ปรนัย (เลือกตอบ)', auto: true },
  match: { label: 'จับคู่โยงเส้น', auto: true },
  select: { label: 'ขีดเส้นใต้คำในข้อความ', auto: true },
  essay: { label: 'อัตนัย (เขียนตอบ)', auto: false },
  draw: { label: 'วาด / วงบนรูปภาพ', auto: false },
};
export const isAutoType = (t) => !!QTYPES[t]?.auto;
export const isProbation = (d) => Number(d) < 360;
