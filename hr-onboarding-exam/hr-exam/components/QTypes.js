'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** A choice / match item: text, a picture, or both. */
export function Item({ v, className = '' }) {
  if (v && typeof v === 'object') {
    return (
      <span className={`qi ${className}`}>
        {v.img && <img src={v.img} alt={v.t || 'รูปภาพ'} className="qi-img" />}
        {v.t && <span className="qi-t">{v.t}</span>}
      </span>
    );
  }
  return <span className={`qi ${className}`}><span className="qi-t">{v}</span></span>;
}

const COLORS = ['#0f6b4f', '#2f6fd1', '#c2410c', '#7c3aed', '#be185d', '#0e7490', '#a16207', '#15803d', '#b91c1c', '#475569'];

/**
 * Matching: tap an item on the left, then its partner on the right; a line joins them.
 * value: { leftIndex: rightIndex } (right indexes as displayed).
 */
export function MatchQ({ left, right, value = {}, onChange }) {
  const box = useRef(null);
  const L = useRef([]);
  const R = useRef([]);
  const [pick, setPick] = useState(null);
  const [lines, setLines] = useState([]);

  const measure = useCallback(() => {
    const b = box.current?.getBoundingClientRect();
    if (!b) return;
    const out = [];
    for (const [li, ri] of Object.entries(value)) {
      const a = L.current[li]?.getBoundingClientRect();
      const c = R.current[ri]?.getBoundingClientRect();
      if (!a || !c) continue;
      out.push({ li: Number(li), x1: a.right - b.left, y1: a.top + a.height / 2 - b.top, x2: c.left - b.left, y2: c.top + c.height / 2 - b.top });
    }
    setLines(out);
  }, [value]);

  useLayoutEffect(() => { measure(); }, [measure]);
  useEffect(() => {
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    window.addEventListener('resize', measure);
    const imgs = box.current?.querySelectorAll('img') || [];
    imgs.forEach((im) => im.addEventListener('load', measure));
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); imgs.forEach((im) => im.removeEventListener('load', measure)); };
  }, [measure]);

  const tapLeft = (i) => {
    if (value[i] !== undefined && pick === null) { const n = { ...value }; delete n[i]; onChange(n); return; }
    setPick(pick === i ? null : i);
  };
  const tapRight = (j) => {
    if (pick === null) return;
    const n = {};
    for (const [k, v] of Object.entries(value)) if (v !== j && Number(k) !== pick) n[k] = v; // a right item joins one left item
    n[pick] = j;
    onChange(n);
    setPick(null);
  };
  const usedRight = new Map(Object.entries(value).map(([k, v]) => [v, Number(k)]));

  return (
    <div className="mq" ref={box}>
      <svg className="mq-lines" aria-hidden="true">
        {lines.map((l) => (
          <g key={l.li}>
            <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={COLORS[l.li % COLORS.length]} strokeWidth="3" strokeLinecap="round" />
            <circle cx={l.x1} cy={l.y1} r="5" fill={COLORS[l.li % COLORS.length]} />
            <circle cx={l.x2} cy={l.y2} r="5" fill={COLORS[l.li % COLORS.length]} />
          </g>
        ))}
      </svg>
      <div className="mq-col">
        {left.map((v, i) => (
          <button key={i} type="button" ref={(el) => (L.current[i] = el)} onClick={() => tapLeft(i)}
            className={`mq-it ${pick === i ? 'pick' : ''} ${value[i] !== undefined ? 'on' : ''}`}
            style={value[i] !== undefined ? { '--c': COLORS[i % COLORS.length] } : undefined}
            aria-pressed={pick === i} aria-label={`ฝั่งซ้ายข้อ ${i + 1}`}>
            <Item v={v} />
          </button>
        ))}
      </div>
      <div className="mq-col">
        {right.map((v, j) => {
          const li = usedRight.get(j);
          return (
            <button key={j} type="button" ref={(el) => (R.current[j] = el)} onClick={() => tapRight(j)}
              className={`mq-it right ${li !== undefined ? 'on' : ''} ${pick !== null ? 'ready' : ''}`}
              style={li !== undefined ? { '--c': COLORS[li % COLORS.length] } : undefined} aria-label={`ฝั่งขวาข้อ ${j + 1}`}>
              <Item v={v} />
            </button>
          );
        })}
      </div>
      <p className="mq-hint">{pick === null ? 'แตะข้อทางซ้าย แล้วแตะคู่ของมันทางขวา · แตะข้อที่โยงแล้วเพื่อยกเลิก' : 'แตะคำตอบทางขวาเพื่อโยงเส้น'}</p>
    </div>
  );
}

/** Underline: tap words or phrases in the passage to underline them. value: [segmentIndex]. */
export function SelectQ({ segs, value = [], onChange }) {
  const set = new Set(value);
  return (
    <div className="sq">
      <p className="sq-text">
        {segs.map((s, i) => (s.sel ? (
          <button key={i} type="button" className={`sq-w ${set.has(i) ? 'on' : ''}`} aria-pressed={set.has(i)}
            onClick={() => onChange(set.has(i) ? value.filter((x) => x !== i) : [...value, i])}>{s.t}</button>
        ) : <span key={i}>{s.t}</span>))}
      </p>
      <p className="mq-hint">แตะคำที่ต้องการขีดเส้นใต้ แตะซ้ำเพื่อยกเลิก · เลือกได้หลายคำ</p>
    </div>
  );
}

/**
 * Draw / circle on a picture (or a blank page). value: JPEG data URL of the result.
 * Strokes are kept so "undo" works; the picture is exported at up to 1000 px wide.
 */
export function DrawQ({ img, value, onChange }) {
  const cv = useRef(null);
  const bg = useRef(null);
  const strokes = useRef([]);
  const cur = useRef(null);
  const [color, setColor] = useState('#e11d48');
  const [size, setSize] = useState({ w: 1000, h: 700 });
  const [count, setCount] = useState(0);

  // Background: the saved drawing when coming back to this question, else the question's picture.
  useEffect(() => {
    const src = value || img;
    if (!src) { bg.current = null; setSize({ w: 1000, h: 700 }); return; }
    const im = new Image();
    im.onload = () => {
      bg.current = im;
      const w = Math.min(1000, im.naturalWidth || 1000);
      setSize({ w, h: Math.round((w * im.naturalHeight) / im.naturalWidth) || 700 });
      setCount((n) => n + 1);
    };
    im.src = src;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img]);

  const paint = useCallback(() => {
    const c = cv.current; if (!c) return;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    if (bg.current) g.drawImage(bg.current, 0, 0, c.width, c.height);
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const s of [...strokes.current, ...(cur.current ? [cur.current] : [])]) {
      g.strokeStyle = s.color; g.lineWidth = s.w;
      g.beginPath();
      s.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (s.pts.length === 1) g.lineTo(s.pts[0][0] + 0.1, s.pts[0][1]);
      g.stroke();
    }
  }, []);
  useEffect(() => { paint(); }, [size, paint, count]);

  const pos = (e) => {
    const r = cv.current.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * cv.current.width, ((e.clientY - r.top) / r.height) * cv.current.height];
  };
  const save = () => onChange(cv.current.toDataURL('image/jpeg', 0.72));
  const down = (e) => { e.preventDefault(); cv.current.setPointerCapture(e.pointerId); cur.current = { color, w: Math.max(3, size.w / 160), pts: [pos(e)] }; paint(); };
  const move = (e) => { if (!cur.current) return; cur.current.pts.push(pos(e)); paint(); };
  const up = () => { if (!cur.current) return; strokes.current.push(cur.current); cur.current = null; setCount((n) => n + 1); save(); };
  const undo = () => { strokes.current.pop(); setCount((n) => n + 1); setTimeout(() => (strokes.current.length || img ? save() : onChange('')), 0); };
  const clear = () => {
    strokes.current = [];
    if (img) { const im = new Image(); im.onload = () => { bg.current = im; setCount((n) => n + 1); setTimeout(save, 0); }; im.src = img; }
    else { bg.current = null; setCount((n) => n + 1); onChange(''); }
  };

  return (
    <div className="dq">
      <div className="dq-tools">
        {['#e11d48', '#2563eb', '#16a34a', '#111827'].map((c) => (
          <button key={c} type="button" className={`dq-c ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label="เลือกสีปากกา" />
        ))}
        <span className="spacer" />
        <button type="button" className="xbtn ghost sm" onClick={undo} disabled={!count && !strokes.current.length}>ย้อนกลับ</button>
        <button type="button" className="xbtn ghost sm" onClick={clear}>ล้างทั้งหมด</button>
      </div>
      <canvas ref={cv} width={size.w} height={size.h} className="dq-cv"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => e.buttons && up()} />
      <p className="mq-hint">ใช้นิ้วหรือเมาส์วาด วง หรือขีดเส้นบนภาพ</p>
    </div>
  );
}
