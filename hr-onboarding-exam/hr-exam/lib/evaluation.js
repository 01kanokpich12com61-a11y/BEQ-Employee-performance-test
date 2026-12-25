// Probation evaluation form (แบบประเมินผลการทดลองงาน) that HR fills in after each exam and prints.
export const EVAL_STAGES = [7, 30, 60, 90, 119];
// After a probation extension there may be an extra final round, numbered by its day (119 + days extended).
export const FINAL = 119;
export const MAX_EXT = 240; // the extra round stays below the yearly rounds (360+)
export const isExtStage = (s) => Number(s) > FINAL && Number(s) <= FINAL + MAX_EXT;
/** A probation stage that has an evaluation: 7/30/60/90/119, or an extra round after an extension. */
export const isEvalStage = (s) => EVAL_STAGES.includes(Number(s)) || isExtStage(s);

export const CRITERIA = [
  'การรักษาและปฏิบัติตามกฎข้อบังคับของบริษัท',
  'ตรงต่อเวลา ความขยัน ซื่อสัตย์ สุจริตในหน้าที่',
  'ทัศนคติและความกระตือรือร้นในการทำงาน',
  'เชื่อฟังคำสั่งและคำแนะนำของหัวหน้างาน',
  'มนุษย์สัมพันธ์กับเพื่อนร่วมงาน',
  'ความร่วมมือกับการทำงานเป็นทีม',
  'ความสามารถในการเรียนรู้งาน',
  'ความรับผิดชอบในหน้าที่และงานที่ได้รับมอบหมาย',
  'ความรู้ ความละเอียดรอบคอบ ความถูกต้อง และคุณภาพของงาน',
  'การแก้ไขข้อบกพร่องต่องานที่ผิดพลาด',
];

export const COMMENT_ROLES = [
  ['employee', 'ความเห็นสำหรับพนักงาน'],
  ['supervisor', 'ความเห็นสำหรับผู้บังคับบัญชาชั้นต้น'],
  ['top', 'ความเห็นสำหรับผู้บังคับบัญชาสูงสุด'],
  ['admin', 'ความเห็นสำหรับฝ่ายบริหารสำนักงาน'],
];

export const ATTEND = [
  ['absent', 'ขาดงาน'],
  ['personal', 'ลากิจ'],
  ['sick', 'ลาป่วย'],
  ['other', 'อื่นๆ'],
  ['warnings', 'ใบเตือน (ใบ)'],
];

/** Total as a percentage of the 10 × 5 maximum; null until every item is rated. */
export function totalPercent(ratings) {
  const r = (ratings || []).map(Number);
  if (r.length !== CRITERIA.length || r.some((x) => !(x >= 1 && x <= 5))) return null;
  return Math.round((r.reduce((a, b) => a + b, 0) / (CRITERIA.length * 5)) * 100);
}

const numOrNull = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 999 ? n : undefined;
};

export function cleanEvaluation(b) {
  const stage = Number(b.stage);
  if (!isEvalStage(stage)) return { error: 'ระยะประเมินไม่ถูกต้อง' };
  const out = { stage };
  for (const [k] of ATTEND) {
    const v = numOrNull(b[k]);
    if (v === undefined) return { error: 'จำนวนวันลา/ขาด ต้องเป็นตัวเลข' };
    out[k] = k === 'warnings' && v !== null ? Math.round(v) : v;
  }
  const ratings = Array.isArray(b.ratings) ? b.ratings.slice(0, CRITERIA.length) : [];
  out.ratings = CRITERIA.map((_, i) => {
    const n = Number(ratings[i]);
    return n >= 1 && n <= 5 ? Math.round(n) : null;
  });
  // ผ่าน is on the company form only from 60 days on (7 and 30 days: ไม่ผ่าน / ทดลองงานต่อ)
  out.result = (stage >= 60 ? ['pass', 'fail', 'continue'] : ['fail', 'continue']).includes(b.result) ? b.result : null;
  const c = b.comments || {};
  out.comments = Object.fromEntries(COMMENT_ROLES.map(([k]) => [k, String(c[k] || '').slice(0, 1500)]));
  return { data: out };
}

