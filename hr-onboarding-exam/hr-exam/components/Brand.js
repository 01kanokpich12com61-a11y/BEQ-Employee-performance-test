/** Wordmark: the company logo + product name. */
export default function Brand({ company, light = false }) {
  return (
    <div className={`brand ${light ? 'light' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="brand-logo" src="/brand-logo.png" alt="" width="34" height="34" />
      <span className="brand-name">แบบทดสอบพนักงาน</span>
      {company && <span className="brand-co">{company}</span>}
    </div>
  );
}
