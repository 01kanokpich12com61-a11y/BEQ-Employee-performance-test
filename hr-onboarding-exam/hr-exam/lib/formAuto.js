// Reads the words printed on the company's PDF form (labels such as ชื่อ-นามสกุล, ตำแหน่ง, items 1–10,
// ความเห็นสำหรับพนักงาน …) and places every data box next to / under its label, so HR only fine-tunes.
// Client-safe and pure: input is the text pdf.js extracts, output is boxes as fractions of the page.
import { CRITERIA, COMMENT_ROLES, ATTEND, EVAL_STAGES } from './evaluation';
import { FIELD_BY_KEY } from './evalForm';

// Thai text from PDFs often loses or splits tone marks and upper/lower vowels, so labels are compared on a
// "skeleton": consonants and leading vowels only, no spaces, dots or punctuation; ำ (and ํ + า) count as า.
const DROP = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4D\u0000\s.:_\-–—()\/\\'"“”…,]/;
const FILL = /[._…\-–—\s]/;
const skelChar = (c) => (c === '\u0E33' ? 'า' : DROP.test(c) ? '' : c);
export const skeleton = (s) => [...String(s)].map(skelChar).join('');

/** pdf.js items → lines of segments, each char with its x position (pt from the left). */
function buildLines(page) {
  const rows = [];
  for (const it of page.items) {
    const str = String(it.str || '');
    if (!str.trim()) continue;
    let r = rows.find((r) => Math.abs(r.y - it.y) < Math.max(2, (it.h || 10) * 0.25));
    if (!r) rows.push((r = { y: it.y, fs: 0, items: [] }));
    r.items.push(it);
    r.fs = Math.max(r.fs, it.h || 10);
  }
  for (const r of rows) {
    r.items.sort((a, b) => a.x - b.x);
    r.segs = [];
    let seg = null;
    for (const it of r.items) {
      const chars = [...it.str];
      if (!seg || it.x - seg.x1 > Math.max(4, r.fs * 0.45)) r.segs.push((seg = { chars: [], x0: it.x, x1: it.x }));
      chars.forEach((c, k) => seg.chars.push({ c, x0: it.x + (it.w * k) / chars.length, x1: it.x + (it.w * (k + 1)) / chars.length }));
      seg.x1 = Math.max(seg.x1, it.x + it.w);
    }
    for (const s of r.segs) {
      s.skel = ''; s.map = [];
      s.chars.forEach((ch, i) => { const k = skelChar(ch.c); if (k) { s.skel += k; s.map.push(i); } });
    }
  }
  return rows.sort((a, b) => b.y - a.y); // top of page first
}

/** Every segment whose skeleton matches re; gives the x where the matched label ends. */
function findAll(lines, re) {
  const out = [];
  lines.forEach((line, li) => line.segs.forEach((seg) => {
    const m = re.exec(seg.skel);
    if (!m) return;
    const end = seg.chars[seg.map[m.index + m[0].length - 1]];
    const start = seg.chars[seg.map[m.index]];
    out.push({ line, li, seg, x0: start.x0, x1: end.x1, endIdx: seg.map[m.index + m[0].length - 1] });
  }));
  return out;
}

const LABELS = {
  name: /^ชอ(?:นาม)?สกล|^ชอพนกงาน/,
  nickname: /^ชอเลน/,
  position: /^ตาแหนง/,
  department: /^(?:ฝาย|แผนก|หนวยงาน)(?!บรหาร)/,
  emp_code: /^รหสพนกงาน/,
  start_date: /^(?:วนท?เรม(?:ทา)?งาน|วนบรรจ|เรมงานวนท)/,
  end_date: /^(?:วนครบกาหนด|ครบกาหนดทดลอง|วนสนสดทดลอง|วนครบทดลอง)/,
};
const ATTEND_RE = { absent: /^ขาดงาน/, personal: /^ลากจ/, sick: /^ลาปวย/, other: /^อนๆ/, warnings: /^ใบเตอน/ };
const ROLE_RE = {
  employee: /^ความเหนสาหรบพนกงาน/,
  supervisor: /^ความเหนสาหรบผบงคบบญชาชน/,
  top: /^ความเหนสาหรบผบงคบบญชา(?!ชน)/,
  admin: /^ความเหนสาหรบฝาย/,
};

export function autoPlace(pages) {
  const fields = [];
  const put = (key, page, W, H, b) => {
    if (fields.some((f) => f.key === key) || !FIELD_BY_KEY[key]) return;
    const r = (v) => Math.round(v * 10000) / 10000;
    fields.push({ key, page, x: r(Math.max(0, b.x / W)), y: r(Math.max(0, b.y / H)), w: r(Math.max(0.006, b.w / W)), h: r(Math.max(0.006, b.h / H)),
      size: Math.round(Math.min(14, Math.max(8, b.size)) * 2) / 2, lh: b.lh || 1.2, align: b.align || 'left', ...(b.step ? { step: r(b.step / H) } : {}) });
  };
  const textCount = pages.reduce((n, p) => n + p.items.filter((i) => String(i.str).trim()).length, 0);
  if (!textCount) return { fields, scanned: true };

  pages.forEach((pg, pi) => {
    const W = pg.w, H = pg.h;
    const lines = buildLines(pg);
    const top = (line, k = 0.95) => H - (line.y + line.fs * k); // pt from the top of the page

    // 1) one-line fields: box from the end of the label to the next label (or the end of the dotted line)
    const heads = Object.entries(LABELS).flatMap(([key, re]) => findAll(lines, re).map((m) => ({ key, ...m })));
    for (const m of heads) {
      const { line, seg } = m;
      let right = W - 24;
      const nexts = heads.filter((o) => o.line === line && o.x0 > m.x1 + 2).map((o) => o.x0 - 8);
      const nextSeg = line.segs.find((s) => s.x0 > m.x1 + 2 && !/^[._…\-–—\s]*$/.test(s.chars.map((c) => c.c).join('')));
      if (nexts.length) right = Math.min(right, ...nexts);
      // dotted line right after the label (in the same segment or the next ones)
      let fillEnd = 0;
      for (let i = m.endIdx + 1; i < seg.chars.length && FILL.test(seg.chars[i].c); i++) fillEnd = seg.chars[i].x1;
      if (fillEnd > m.x1 + 20) right = Math.min(right, fillEnd);
      else if (nextSeg && !nexts.length && nextSeg.x0 < right) right = Math.max(m.x1 + 60, Math.min(right, W - 24));
      const fs = line.fs;
      put(m.key, pi, W, H, { x: m.x1 + 3, y: H - line.y - fs * 1.15, w: Math.max(30, right - m.x1 - 3), h: fs * 1.45, size: fs });
    }

    // 2) attendance table: header row ครั้งที่ | ระยะเวลา | ขาดงาน | ลากิจ …; boxes under each heading,
    //    one row per evaluation round (step = row height, so each round prints on its own row)
    const absentHit = findAll(lines, ATTEND_RE.absent)[0];
    if (absentHit) {
      const hl = absentHit.line;
      const cols = [];
      const add = (key, re) => { const s = hl.segs.find((g) => re.test(g.skel)); if (s) cols.push({ key, x0: s.x0, x1: s.x1, c: (s.x0 + s.x1) / 2 }); };
      add('round_no', /^ครงท/); add('round_label', /^ระยะ/);
      for (const [k] of ATTEND) add(k, ATTEND_RE[k]);
      cols.sort((a, b) => a.c - b.c);
      const firstX = cols[0]?.x0 ?? 0, lastX = cols.at(-1)?.x1 ?? W;
      // rows: lines below the header that have text inside the table's left columns (e.g. "1." / "7 วัน")
      const below = lines.filter((l) => l.y < hl.y - hl.fs * 0.6 && l.y > hl.y - 260 &&
        l.segs.some((s) => s.x0 >= firstX - 12 && s.x1 <= (cols[1]?.x1 ?? lastX) + 12));
      const rowYs = [];
      for (const l of below) { if (rowYs.length && rowYs.at(-1) - l.y < hl.fs * 1.2) continue; rowYs.push(l.y); if (rowYs.length === EVAL_STAGES.length) break; }
      // keep only evenly spaced rows directly under each other (stop at the first bigger gap)
      const diffs = [];
      for (let i = 1; i < rowYs.length; i++) {
        const d = rowYs[i - 1] - rowYs[i];
        if (d > hl.fs * 4 || (diffs.length && Math.abs(d - diffs[0]) > hl.fs * 0.8)) break;
        diffs.push(d);
      }
      const step = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
      const baseY = rowYs[0] ?? hl.y - hl.fs * 2.2;
      cols.forEach((col, i) => {
        const lo = i ? (cols[i - 1].c + col.c) / 2 : col.x0 - 6;
        const hi = i < cols.length - 1 ? (col.c + cols[i + 1].c) / 2 : col.x1 + 6;
        put(col.key, pi, W, H, { x: lo + 2, y: H - baseY - hl.fs * 1.15, w: hi - lo - 4, h: hl.fs * 1.45, size: hl.fs + 1, align: 'center', step });
      });
    }

    // 3) score columns 5 4 3 2 1 and the 10 items
    let colsR = null;
    for (const l of lines) {
      const digits = l.segs.flatMap((s) => s.chars).filter((c) => /[1-5]/.test(c.c));
      const all = l.segs.map((s) => s.skel).join('');
      if (all === '54321' && digits.length === 5) { colsR = { xs: digits.map((d) => (d.x0 + d.x1) / 2), line: l }; break; }
    }
    const crit = CRITERIA.map((c, i) => {
      const k = skeleton(c).slice(0, 7);
      return findAll(lines, new RegExp(`^${i + 1}(?!\\d)${k}`))[0] || findAll(lines, new RegExp(`^${k}`))[0] || null;
    });
    const totalHit = findAll(lines, /^คะแนนรวม|^รวมคะแนน/).find((m) => !colsR || m.line.y < colsR.line.y) || null;
    if (colsR) {
      const g = (colsR.xs[4] - colsR.xs[0]) / 4;
      const x = colsR.xs[0] - g / 2, w = g * 5;
      crit.forEach((m, i) => {
        if (!m) return;
        const t = top(m.line, 1.05);
        const nextM = crit.slice(i + 1).find(Boolean);
        const bottom = nextM ? top(nextM.line, 1.05) : totalHit ? top(totalHit.line, 1.05) : t + m.line.fs * 2.4;
        put(`rate_${i + 1}`, pi, W, H, { x, y: t, w, h: Math.max(m.line.fs * 1.3, bottom - t), size: m.line.fs + 2, align: 'center' });
      });
      if (totalHit) put('total_pct', pi, W, H, { x, y: top(totalHit.line, 1.1), w, h: totalHit.line.fs * 2.4, size: totalHit.line.fs + 2, align: 'center' });
    } else if (totalHit) {
      put('total_pct', pi, W, H, { x: totalHit.x1 + 4, y: H - totalHit.line.y - totalHit.line.fs * 1.15, w: 60, h: totalHit.line.fs * 1.45, size: totalHit.line.fs, align: 'center' });
    }

    // 4) result tick boxes: just left of "ไม่ผ่าน" / "ทดลองงานต่อ" (or on the empty box printed there)
    for (const [key, re] of [['result_fail', /^ไมผาน(?!เกณฑ)/], ['result_continue', /^ทดลองงานตอ|^ผานการทดลองงาน|^ผานทดลองงาน/]]) {
      const m = findAll(lines, re).find((h) => h.seg.skel.length <= 16);
      if (!m) continue;
      const fs = m.line.fs;
      const boxChar = m.seg.chars.slice(0, m.seg.map[0] ?? 0).reverse().find((c) => /[□☐❑▢◻]/.test(c.c))
        || m.line.segs.flatMap((s) => s.chars).filter((c) => /[□☐❑▢◻]/.test(c.c) && c.x1 <= m.x0 && m.x0 - c.x1 < fs * 2).pop();
      const cx = boxChar ? (boxChar.x0 + boxChar.x1) / 2 : m.x0 - fs * 0.9;
      put(key, pi, W, H, { x: cx - fs * 0.6, y: H - m.line.y - fs * 0.95, w: fs * 1.2, h: fs * 1.2, size: fs + 1, align: 'center' });
    }
  });

  // 5) comment areas: the k-th "ความเห็นสำหรับพนักงาน" in reading order belongs to the k-th round (7, 30, 60 …)
  const byRole = Object.fromEntries(COMMENT_ROLES.map(([r]) => [r, []]));
  const pageLines = pages.map((pg) => buildLines(pg));
  pageLines.forEach((lines, pi) => {
    for (const [r, re] of Object.entries(ROLE_RE)) for (const m of findAll(lines, re)) byRole[r].push({ ...m, pi });
  });
  for (const [role, hits] of Object.entries(byRole)) {
    hits.sort((a, b) => a.pi - b.pi || b.line.y - a.line.y || a.x0 - b.x0);
    hits.slice(0, EVAL_STAGES.length).forEach((m, k) => {
      const { w: W, h: H } = pages[m.pi];
      const lines = pageLines[m.pi];
      const fs = m.line.fs;
      // column: halfway to the neighbouring comment headings on the same line
      const same = Object.values(byRole).flat().filter((o) => o.pi === m.pi && o.line === m.line).map((o) => (o.seg.x0 + o.seg.x1) / 2).sort((a, b) => a - b);
      const c = (m.seg.x0 + m.seg.x1) / 2;
      const gaps = same.slice(1).map((x, i) => x - same[i]);
      const span = gaps.length ? Math.min(...gaps) : Math.min(W - 48, (m.seg.x1 - m.seg.x0) * 2.2);
      const left = Math.max(20, c - span / 2 + 4), right = Math.min(W - 20, c + span / 2 - 4);
      // skip a wrapped second line of the heading (e.g. "ต้น", "สูงสุด", "สำนักงาน")
      let headBottom = m.line.y;
      const cont = lines.find((l) => l.y < m.line.y && m.line.y - l.y < fs * 1.7 && l.segs.some((s) => s.x1 > left && s.x0 < right && s.skel.length <= 10));
      if (cont) headBottom = cont.y;
      const y0 = H - headBottom + fs * 0.55;
      const sign = lines.find((l) => l.y < headBottom - fs && l.segs.some((s) => s.x1 > left && s.x0 < right && /^(?:ลงชอ|ลงนาม|ความเหน|สาหรบพนกงาน)/.test(s.skel)));
      const y1 = sign ? H - (sign.y + sign.fs) - 4 : y0 + H * 0.12;
      fields.some((f) => f.key === `c_${role}_${EVAL_STAGES[k]}`) || fields.push({
        key: `c_${role}_${EVAL_STAGES[k]}`, page: m.pi,
        x: +(left / W).toFixed(4), y: +(y0 / H).toFixed(4), w: +((right - left) / W).toFixed(4), h: +(Math.max(fs * 2, y1 - y0) / H).toFixed(4),
        size: Math.round(Math.min(13, Math.max(8, fs)) * 2) / 2, lh: 1.9, align: 'left',
      });
    });
  }
  return { fields, scanned: false };
}
