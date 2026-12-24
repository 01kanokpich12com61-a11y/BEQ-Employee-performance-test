'use client';
import { useEffect, useRef, useState } from 'react';
import { dmy, parseDateInput } from '@/lib/util';

/**
 * Date box shown as วว/ดด/ปปปป (พ.ศ.), day first, whatever language the browser is set to.
 * Type the digits (the slashes go in by themselves) or pick from the calendar button.
 * value / onChange use 'YYYY-MM-DD' like <input type="date">; onChange gets { target: { value } }.
 */
export default function DateInput({ value, onChange, required, id, ...rest }) {
  const [text, setText] = useState(dmy(value));
  const box = useRef(null);
  const pick = useRef(null);
  useEffect(() => { if ((parseDateInput(text) || '') !== (value || '')) setText(dmy(value)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [value]);

  const emit = (iso) => onChange?.({ target: { value: iso } });
  function type(raw) {
    // day and month take up to 2 digits each (a slash ends one early, as in 1/5/2569), the year 4
    const seg = [''];
    for (const ch of raw) {
      const i = seg.length - 1;
      if (ch === '/' || ch === '.' || ch === '-') { if (seg[i] && i < 2) seg.push(''); continue; }
      if (!/\d/.test(ch)) continue;
      if (i < 2 && seg[i].length === 2) { seg.push(ch); continue; }
      if (i === 2 && seg[i].length === 4) continue;
      seg[i] += ch;
    }
    let t = seg.join('/');
    // a slash right after a full day or month, so the next digit goes into the next part
    if (seg.length < 3 && seg[seg.length - 1].length === 2 && raw.length >= text.length) t += '/';
    setText(t);
    const iso = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t) ? parseDateInput(t) : null;
    box.current?.setCustomValidity(t && !iso ? 'กรอกวันที่เป็น วว/ดด/ปปปป เช่น 26/10/2569' : '');
    emit(iso || '');
  }
  function fromCalendar(iso) {
    if (!iso) return;
    setText(dmy(iso)); box.current?.setCustomValidity(''); emit(iso);
  }
  return (
    <span className="di">
      <input ref={box} id={id} type="text" inputMode="numeric" placeholder="วว/ดด/ปปปป" value={text} required={required}
        onChange={(e) => type(e.target.value)} autoComplete="off" {...rest} />
      <button type="button" className="di-cal" aria-label="เลือกจากปฏิทิน" title="เลือกจากปฏิทิน"
        onClick={() => { const p = pick.current; if (!p) return; p.value = value || ''; try { p.showPicker(); } catch { p.focus(); p.click(); } }}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
      </button>
      <input ref={pick} type="date" className="di-native" tabIndex={-1} aria-hidden="true" onChange={(e) => fromCalendar(e.target.value)} />
    </span>
  );
}
