export function appUrl() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.VERCEL_URL) return 'https://' + process.env.VERCEL_URL;
  return 'http://localhost:3000';
}

export function examLink(token) {
  return `${appUrl()}/exam/${token}`;
}

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** 'YYYY-MM-DD' or Date -> '17 ธ.ค. 2569' */
export function thDate(d) {
  if (!d) return '-';
  const s = typeof d === 'string' ? d.slice(0, 10) : isoDate(d);
  const [y, m, dd] = s.split('-').map(Number);
  if (!y) return '-';
  return `${dd} ${TH_MONTHS[m - 1]} ${y + 543}`;
}

export function thDateTime(d) {
  if (!d) return '-';
  const dt = new Date(d);
  const bkk = new Date(dt.getTime() + 7 * 3600 * 1000);
  const hh = String(bkk.getUTCHours()).padStart(2, '0');
  const mm = String(bkk.getUTCMinutes()).padStart(2, '0');
  return `${thDate(bkk.toISOString().slice(0, 10))} ${hh}:${mm}`;
}

/** Date object from Postgres DATE -> 'YYYY-MM-DD' (Postgres DATE arrives as local-midnight Date) */
export function isoDate(d) {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function bkkToday() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * Parse a date typed by HR: YYYY-MM-DD, DD/MM/YYYY, D/M/YY, Buddhist years (25xx), Excel serial numbers.
 * Returns 'YYYY-MM-DD' or null.
 */
export function parseDateInput(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    return new Date(ms).toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let y, m, d;
  let mt = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (mt) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
  else {
    mt = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
    if (!mt) return null;
    d = +mt[1]; m = +mt[2]; y = +mt[3];
    if (y < 100) y += y > 50 ? 2500 : 2000; // 2-digit: 67 -> 2567 (BE), 24 -> 2024
  }
  if (y > 2400) y -= 543;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const chk = new Date(iso + 'T00:00:00Z');
  if (isNaN(chk) || chk.getUTCDate() !== d) return null;
  return iso;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function num(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** "4 ครั้ง รวม 2 นาที 10 วินาที" — how often and how long an employee left the exam page. */
export function awayText(count, ms) {
  const n = Number(count) || 0;
  if (!n) return '';
  const s = Math.round((Number(ms) || 0) / 1000);
  const m = Math.floor(s / 60), r = s % 60;
  const dur = s < 1 ? 'ไม่ถึง 1 วินาที' : m ? `${m} นาที${r ? ` ${r} วินาที` : ''}` : `${r} วินาที`;
  return `${n} ครั้ง รวม ${dur}`;
}

export function fmtScore(v) {
  const n = num(v);
  if (n === null) return '-';
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export const STATUS_TH = {
  pending: 'รอส่ง',
  sent: 'ส่งแล้ว',
  in_progress: 'กำลังทำ',
  submitted: 'รอตรวจ',
  graded: 'ตรวจแล้ว',
  expired: 'ยกเลิก',
};

/** 'YYYY-MM-DD' (or a Date) → 'วว/ดด/ปปปป' with the Buddhist-era year, day first. */
export function dmy(v) {
  if (!v) return '';
  const s = v instanceof Date ? v.toISOString() : String(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${+m[1] + 543}` : '';
}
/** A timestamp → 'วว/ดด/ปปปป ชช:นน' in Bangkok time. */
export function dmyTime(v) {
  if (!v) return '';
  const t = new Date(new Date(v).getTime() + 7 * 3600e3).toISOString();
  return `${dmy(t)} ${t.slice(11, 16)}`;
}

/** คำนำหน้าชื่อ ที่ใช้บ่อย (พิมพ์อย่างอื่นเองได้) */
export const NAME_TITLES = ['นาย', 'นาง', 'นางสาว', 'ดร.', 'นพ.', 'พญ.', 'ทพ.', 'ทพญ.'];
/** 'นางสาว' + 'สมใจ รักงาน' → 'นางสาวสมใจ รักงาน' (Thai writes the title straight onto the name). */
export function withTitle(e) {
  if (!e) return '';
  const t = (e.name_title || '').trim();
  return t ? `${t}${/[a-z.]$/i.test(t) && !t.endsWith('.') ? ' ' : ''}${e.full_name}` : e.full_name;
}

/** Valid "HH:MM" (24-hour) or null. */
export function hhmm(v) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}` : null;
}

/** The moment a Bangkok date + "HH:MM" happens (Bangkok is UTC+7 all year). */
export const bkkMoment = (iso, time) => new Date(`${String(iso).slice(0, 10)}T${time || '00:00'}:00+07:00`);

/**
 * When a paper may be taken: opens at open_time on its first day (the department's exam date for a quarterly
 * round, otherwise the day it was sent) and closes at close_time on its due date. Without times it is open
 * all day; without a close time the paper stays open (submitting late is only flagged).
 */
export function examWindow({ startDay, dueDay, openTime, closeTime }) {
  const opens = openTime && startDay ? bkkMoment(startDay, openTime) : null;
  const closes = closeTime && dueDay ? bkkMoment(dueDay, closeTime) : null;
  return { opens, closes };
}
