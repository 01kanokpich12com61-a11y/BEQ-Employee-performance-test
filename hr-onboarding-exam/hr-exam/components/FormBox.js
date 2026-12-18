// Draws one data box on top of a page of the company's evaluation form.
// Positions are fractions of the page; font sizes are in pt so print matches the paper.
import { FIELD_BY_KEY } from '@/lib/evalForm';

const RATING_ORDER = [5, 4, 3, 2, 1];

export function boxStyle(f) {
  return { left: `${f.x * 100}%`, top: `${f.y * 100}%`, width: `${f.w * 100}%`, height: `${f.h * 100}%`, fontSize: `${f.size}pt`, lineHeight: f.lh };
}

export default function FormBox({ f, value }) {
  const def = FIELD_BY_KEY[f.key];
  if (!def) return null;
  if (def.kind === 'rating') {
    return (
      <span className="fb-rating">
        {RATING_ORDER.map((s) => <span key={s}>{Number(value) === s ? '✓' : ''}</span>)}
      </span>
    );
  }
  if (def.kind === 'check') return <span className="fb-check">{value ? '✓' : ''}</span>;
  return <span className={`fb-text ${def.kind === 'multi' ? 'multi' : 'one'}`} style={{ textAlign: f.align }}>{value || ''}</span>;
}
