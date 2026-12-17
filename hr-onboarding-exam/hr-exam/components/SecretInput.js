'use client';
import { useState } from 'react';

/** Password / PIN field with an eye button to show or hide what was typed. */
export default function SecretInput({ className = '', ...props }) {
  const [show, setShow] = useState(false);
  return (
    <span className="secret">
      <input {...props} type={show ? 'text' : 'password'} className={className} />
      <button type="button" className="secret-eye" onClick={() => setShow((s) => !s)}
        aria-label={show ? 'ซ่อนรหัส' : 'แสดงรหัส'} aria-pressed={show} title={show ? 'ซ่อนรหัส' : 'แสดงรหัส'}>
        {show ? (
          <svg viewBox="0 0 24 24" aria-hidden><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.1A10.4 10.4 0 0 1 12 5c6 0 9.5 7 9.5 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.9 8.4 2.5 12 2.5 12s3.5 7 9.5 7c1.8 0 3.4-.5 4.8-1.3" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="3" /></svg>
        )}
      </button>
    </span>
  );
}
