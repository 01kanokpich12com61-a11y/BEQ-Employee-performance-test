/**
 * "Underline the words" questions. HR writes the passage and wraps each word or phrase the employee may
 * underline in [brackets]; correct ones go in [*brackets with stars*]:
 *   "พนักงานต้อง [รอหัวหน้า] [*ล้างมือ*] ก่อนเข้า [*สวมถุงมือ*]"
 * Returns segments: { t, sel, ok } — sel = can be underlined, ok = is a correct pick.
 */
export function parseSelect(text) {
  const segs = [];
  const re = /\[(\*?)([^\[\]]+?)\1\]/g;
  let last = 0, m;
  const src = String(text || '');
  while ((m = re.exec(src))) {
    if (m.index > last) segs.push({ t: src.slice(last, m.index), sel: false, ok: false });
    segs.push({ t: m[2].trim(), sel: true, ok: m[1] === '*' });
    last = re.lastIndex;
  }
  if (last < src.length) segs.push({ t: src.slice(last), sel: false, ok: false });
  return segs;
}

/** Score a set of picked segment indexes: partial credit, wrong picks cancel right ones. */
export function scoreSelect(segs, picks, points) {
  const correct = segs.map((s, i) => (s.ok ? i : -1)).filter((i) => i >= 0);
  const set = new Set((Array.isArray(picks) ? picks : []).map(Number).filter((i) => segs[i]?.sel));
  const hits = correct.filter((i) => set.has(i)).length;
  const wrong = [...set].filter((i) => !segs[i].ok).length;
  const frac = correct.length ? Math.max(0, hits - wrong) / correct.length : 0;
  return { score: Math.round(frac * points * 100) / 100, perfect: hits === correct.length && wrong === 0, picks: [...set] };
}
