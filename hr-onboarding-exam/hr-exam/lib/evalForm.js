// The company's own PDF evaluation form: which data boxes HR can place on it, and what each box prints.
// Client-safe (no database imports).
import { EVAL_STAGES, CRITERIA, COMMENT_ROLES, ATTEND, totalPercent } from './evaluation';

// kind: text = one line, multi = wrapping paragraph, check = ✓ when true, rating = row of 5 columns (5 → 1), ✓ under the score.
const T = (key, label, group, kind = 'text', size = {}) => ({ key, label, group, kind, ...size });

export const FORM_GROUPS = ['ข้อมูลพนักงาน', 'รอบที่เลือกพิมพ์', 'คะแนน 10 ข้อ (รอบที่เลือกพิมพ์)', ...EVAL_STAGES.map((s) => `ความเห็น ${s} วัน`)];

export const FORM_FIELDS = [
  T('name', 'ชื่อ-นามสกุล', FORM_GROUPS[0]),
  T('nickname', 'ชื่อเล่น', FORM_GROUPS[0]),
  T('position', 'ตำแหน่ง', FORM_GROUPS[0]),
  T('department', 'ฝ่าย / แผนก', FORM_GROUPS[0]),
  T('emp_code', 'รหัสพนักงาน', FORM_GROUPS[0]),
  T('start_date', 'วันเริ่มงาน', FORM_GROUPS[0]),
  T('end_date', 'วันครบกำหนดทดลองงาน', FORM_GROUPS[0]),
  T('round_no', 'ครั้งที่', FORM_GROUPS[1], 'text', { w: 0.05, align: 'center' }),
  T('round_label', 'ระยะเวลา (เช่น 7 วัน)', FORM_GROUPS[1], 'text', { w: 0.08, align: 'center' }),
  ...ATTEND.map(([k, l]) => T(k, l, FORM_GROUPS[1], 'text', { w: 0.06, align: 'center' })),
  T('total_pct', 'คะแนนรวม %', FORM_GROUPS[1], 'text', { w: 0.08, align: 'center' }),
  T('result_fail', '✓ ไม่ผ่าน', FORM_GROUPS[1], 'check'),
  T('result_continue', '✓ ทดลองงานต่อ', FORM_GROUPS[1], 'check'),
  ...CRITERIA.map((c, i) => T(`rate_${i + 1}`, `ข้อ ${i + 1} ${c}`, FORM_GROUPS[2], 'rating')),
  ...EVAL_STAGES.flatMap((s, si) => COMMENT_ROLES.map(([r, l]) => T(`c_${r}_${s}`, `${l.replace('ความเห็นสำหรับ', 'ความเห็น')} (${s} วัน)`, FORM_GROUPS[3 + si], 'multi'))),
];

export const FIELD_BY_KEY = Object.fromEntries(FORM_FIELDS.map((f) => [f.key, f]));

/** Table cells with one row per evaluation round: `step` (fraction of page height) moves them down a row per round. */
export const STEP_KEYS = new Set(['round_no', 'round_label', ...ATTEND.map(([k]) => k)]);
export const roundIndex = (stage) => Math.max(0, EVAL_STAGES.indexOf(Number(stage)));

/** Size of a newly placed box, as fractions of the page. */
export function defaultBox(f) {
  if (f.kind === 'multi') return { w: 0.21, h: 0.12, size: 10, lh: 1.9, align: 'left' };
  if (f.kind === 'check') return { w: 0.02, h: 0.016, size: 11, lh: 1, align: 'center' };
  if (f.kind === 'rating') return { w: 0.2, h: 0.03, size: 12, lh: 1, align: 'center' };
  return { w: f.w || 0.22, h: 0.02, size: 11, lh: 1.2, align: f.align || 'left' };
}

const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const num = (v) => (v === null || v === undefined || v === '' ? '' : String(Number(v)));

/** What every box prints for one employee, using the evaluation round chosen for printing. */
export function formValues({ emp, rows, stage, thDate }) {
  const ev = Object.fromEntries(rows.map((r) => [r.stage, r]));
  const cur = ev[stage] || {};
  const v = {
    name: emp.full_name || '', nickname: emp.nickname || '', position: emp.position || '', department: emp.department || '',
    emp_code: emp.emp_code || '',
    start_date: emp.start_date ? thDate(emp.start_date) : '', end_date: emp.start_date ? thDate(addDays(emp.start_date, 118)) : '',
    round_no: String(EVAL_STAGES.indexOf(stage) + 1), round_label: `${stage} วัน`,
    total_pct: totalPercent(cur.ratings) === null ? '' : String(totalPercent(cur.ratings)),
    result_fail: cur.result === 'fail', result_continue: cur.result === 'continue',
  };
  for (const [k] of ATTEND) v[k] = num(cur[k]);
  CRITERIA.forEach((_, i) => { v[`rate_${i + 1}`] = Number(cur.ratings?.[i]) || null; });
  for (const s of EVAL_STAGES) for (const [r] of COMMENT_ROLES) v[`c_${r}_${s}`] = ev[s]?.comments?.[r] || '';
  return v;
}

/** Made-up values shown while HR places boxes, so sizes can be judged. */
export const SAMPLE_VALUES = (() => {
  const v = {
    name: 'สมหญิง ใจดีมาก', nickname: 'หญิง', position: 'เจ้าหน้าที่บุคคล', department: 'แผนกบุคคล', emp_code: 'E0012',
    start_date: '1 ธ.ค. 2569', end_date: '29 มี.ค. 2570', round_no: '1', round_label: '7 วัน',
    absent: '0', personal: '1', sick: '0', other: '0', warnings: '0', total_pct: '86', result_fail: false, result_continue: true,
  };
  CRITERIA.forEach((_, i) => { v[`rate_${i + 1}`] = [5, 4, 4, 5, 4, 3, 5, 4, 4, 4][i]; });
  for (const s of EVAL_STAGES) for (const [r] of COMMENT_ROLES) v[`c_${r}_${s}`] = 'ตั้งใจเรียนรู้งานดี เข้าใจขั้นตอนเร็ว ควรฝึกเรื่องการตรวจทานเอกสารให้ละเอียดขึ้น';
  return v;
})();

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** Validate boxes sent from the editor. */
export function cleanFields(list, pageCount) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const f of list.slice(0, 300)) {
    if (!FIELD_BY_KEY[f?.key] || seen.has(f.key)) continue;
    const page = Math.round(Number(f.page));
    if (!(page >= 0 && page < pageCount)) continue;
    const n = (v, a, b, d) => (Number.isFinite(Number(v)) ? clamp(Number(v), a, b) : d);
    seen.add(f.key);
    out.push({
      key: f.key, page,
      x: n(f.x, 0, 1, 0), y: n(f.y, 0, 1, 0), w: n(f.w, 0.005, 1, 0.2), h: n(f.h, 0.005, 1, 0.02),
      size: n(f.size, 5, 30, 11), lh: n(f.lh, 0.8, 4, 1.2), align: ['left', 'center', 'right'].includes(f.align) ? f.align : 'left',
      ...(STEP_KEYS.has(f.key) && Number(f.step) ? { step: n(f.step, -0.3, 0.3, 0) } : {}),
    });
  }
  return out;
}
