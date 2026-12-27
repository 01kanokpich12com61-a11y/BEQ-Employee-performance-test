'use client';
import { useEffect, useRef } from 'react';

/** A "⋯" button that holds the less-used actions of a row. Closes on outside tap or Esc. */
export default function MoreMenu({ children, label = 'ตัวเลือกเพิ่มเติม' }) {
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => {
      const d = ref.current;
      if (!d?.open) return;
      if (e.type === 'keydown' ? e.key === 'Escape' : !d.contains(e.target)) d.open = false;
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, []);
  return (
    <details className="more" ref={ref}>
      <summary aria-label={label} title={label}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </summary>
      <div className="more-pop" onClick={(e) => { if (e.target.closest('button,a')) setTimeout(() => { if (ref.current) ref.current.open = false; }, 150); }}>{children}</div>
    </details>
  );
}
