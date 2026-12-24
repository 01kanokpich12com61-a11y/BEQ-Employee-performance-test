// Each head's own evaluation is kept under "<level>#<user id>" (level = supervisor | top) in the
// evaluation's scores / results / comments / signs. The plain "supervisor" / "top" keys hold the
// combined result the printed form uses. Older evaluations have only the plain keys.
export const LEVEL_OF = { sup1: 'supervisor', sup2: 'top' };
export const LEVEL_TH = { supervisor: 'หัวหน้าชั้นต้น', top: 'หัวหน้าชั้นสูงสุด' };

/** Every head's own part at one level, earliest first. */
export function entries(v, level) {
  const keys = Object.keys(v?.signs || {}).filter((k) => k.startsWith(level + '#'));
  if (!keys.length) {
    if (!v?.signs?.[level] && !v?.scores?.[level]) return [];
    return [{ key: level, uid: null, ratings: v.scores?.[level] || null, result: v.results?.[level] || null, comment: v.comments?.[level] || '', sign: v.signs?.[level] || null }];
  }
  return keys
    .sort((a, b) => String(v.signs[a]?.at || '').localeCompare(String(v.signs[b]?.at || '')))
    .map((k) => ({ key: k, uid: Number(k.split('#')[1]), ratings: v.scores?.[k] || null, result: v.results?.[k] || null, comment: v.comments?.[k] || '', sign: v.signs[k] }));
}

/** The combined part of one level: item scores averaged (rounded), the result most of them chose (the latest on a tie). */
export function combine(list) {
  const rated = list.filter((x) => Array.isArray(x.ratings));
  const ratings = rated.length ? rated[0].ratings.map((_, i) => Math.round(rated.reduce((s, x) => s + Number(x.ratings[i]), 0) / rated.length)) : null;
  const count = {};
  let result = null, best = 0;
  for (const x of list) if (x.result) { count[x.result] = (count[x.result] || 0) + 1; if (count[x.result] >= best) { best = count[x.result]; result = x.result; } }
  const said = list.filter((x) => x.comment);
  const comment = list.length === 1 ? list[0].comment : said.map((x) => `${x.sign?.name || ''}: ${x.comment}`).join('\n');
  return { ratings, result, comment, sign: list[0]?.sign || null };
}
