'use client';
import { useEffect, useRef, useState } from 'react';

/** Draw a signature with a finger or mouse. onChange gets a PNG data URL, or '' after clearing. */
export default function SignaturePad({ onChange, label = 'ลายเซ็น' }) {
  const ref = useRef(null);
  const drawing = useRef(false);
  const last = useRef(null);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current;
    let lastW = 0;
    const setup = (ctx) => { ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 2.4; ctx.strokeStyle = '#0d1b4a'; };
    // Size the canvas to its box. A phone keyboard opening/closing also fires "resize": keep what was drawn.
    const fit = () => {
      const r = c.getBoundingClientRect();
      if (Math.round(r.width) === lastW && c.width) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const had = lastW ? c.toDataURL('image/png') : null;
      const oldW = lastW;
      lastW = Math.round(r.width);
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      const ctx = c.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); setup(ctx);
      if (had && oldW) {
        const img = new Image();
        img.onload = () => { ctx.drawImage(img, 0, 0, r.width, r.height); };
        img.src = had;
      }
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const pos = (e) => { const r = ref.current.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e) => { e.preventDefault(); ref.current.setPointerCapture(e.pointerId); drawing.current = true; last.current = pos(e); dot(last.current); };
  const dot = (p) => { const ctx = ref.current.getContext('2d'); ctx.beginPath(); ctx.arc(p.x, p.y, 1.1, 0, Math.PI * 2); ctx.fillStyle = '#0d1b4a'; ctx.fill(); };
  const move = (e) => {
    if (!drawing.current) return;
    e.preventDefault();
    const p = pos(e); const ctx = ref.current.getContext('2d');
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false; setEmpty(false);
    onChange?.(ref.current.toDataURL('image/png'));
  };
  const clear = () => {
    const c = ref.current; c.getContext('2d').clearRect(0, 0, c.width, c.height);
    setEmpty(true); onChange?.('');
  };

  return (
    <div className="sig">
      <div className="sig-head"><span>{label}</span><button type="button" className="sig-clear" onClick={clear} disabled={empty}>ล้าง</button></div>
      <div className="sig-box">
        <canvas ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} aria-label="ช่องเซ็นชื่อ" />
        {empty && <span className="sig-ph">เซ็นชื่อตรงนี้</span>}
        <i className="sig-line" aria-hidden="true" />
      </div>
    </div>
  );
}
