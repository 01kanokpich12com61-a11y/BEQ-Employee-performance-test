/** Wordmark: a small path-of-stops glyph + product name. */
export default function Brand({ company, light = false }) {
  return (
    <div className={`brand ${light ? 'light' : ''}`}>
      <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="9" />
        <path d="M7 21.5c4-7 7.5-7 9-4s5 3 9-4.5" fill="none" strokeWidth="2" strokeLinecap="round" />
        <circle cx="7" cy="21.5" r="2.2" /><circle cx="16" cy="17.5" r="2.2" /><circle cx="25" cy="13" r="2.6" className="gold" />
      </svg>
      <span className="brand-name">แบบทดสอบพนักงาน</span>
      {company && <span className="brand-co">{company}</span>}
    </div>
  );
}
