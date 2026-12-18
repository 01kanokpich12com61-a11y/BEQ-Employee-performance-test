/**
 * Exam stages. Probation stages are stored as their day number (1, 7, 14 … 119).
 * Rounds for permanent staff (every 6 months from 1 year) are stored as an equivalent day number
 * so they sort after probation: 12 months = 365, 18 months = 548, 24 months = 730 …
 */
export const PERIODIC_FROM = 360;
export const isPeriodic = (d) => Number(d) >= PERIODIC_FROM;
export const monthsToDay = (mo) => Math.round((Number(mo) * 365) / 12);
export const dayToMonths = (d) => Math.round((Number(d) * 12) / 365);

/** Short label: "วันแรก", "7 วัน", "1 ปี", "1 ปี 6 เดือน". */
export function stageLabel(d) {
  d = Number(d);
  if (d === 1) return 'วันแรก';
  if (!isPeriodic(d)) return `${d} วัน`;
  const mo = dayToMonths(d);
  const y = Math.floor(mo / 12), r = mo % 12;
  return `${y ? `${y} ปี` : ''}${y && r ? ' ' : ''}${r ? `${r} เดือน` : ''}`;
}

/** Name of the stage: "แบบทดสอบวันแรก", "ด่าน 7 วัน", "รอบประเมิน 1 ปี". */
export function stageName(d) {
  d = Number(d);
  if (d === 1) return 'แบบทดสอบวันแรก';
  return isPeriodic(d) ? `รอบประเมิน ${stageLabel(d)}` : `ด่าน ${d} วัน`;
}

/** Probation stages every new department starts with. */
export const PROBATION = [
  { d: 1, title: 'แบบทดสอบวันแรก: ปฐมนิเทศ', mc: 10, es: 1, send: 0, auto: false },
  { d: 7, title: 'แบบทดสอบ 7 วัน', mc: 10, es: 1 },
  { d: 14, title: 'แบบทดสอบ 14 วัน', mc: 10, es: 1 },
  { d: 30, title: 'แบบทดสอบ 30 วัน', mc: 15, es: 2 },
  { d: 60, title: 'แบบทดสอบ 60 วัน', mc: 15, es: 2 },
  { d: 90, title: 'แบบทดสอบ 90 วัน', mc: 20, es: 2 },
  { d: 119, title: 'แบบทดสอบ 119 วัน: ประเมินก่อนผ่านทดลองงาน', mc: 20, es: 3 },
];
