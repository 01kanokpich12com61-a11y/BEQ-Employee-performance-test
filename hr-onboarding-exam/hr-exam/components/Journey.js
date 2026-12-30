/**
 * The probation path: one stop per milestone exam.
 * stops: [{ day, state }] where state is 'passed' | 'failed' | 'waiting' (submitted, grading) |
 *        'open' (link sent, not done) | 'current' (the exam being taken now) | 'missed' | 'ahead'
 * size: 'lg' for the employee page, 'sm' for admin tables.
 */
const LABEL = {
  passed: 'ผ่านแล้ว', failed: 'ยังไม่ผ่าน', waiting: 'รอดำเนินการตรวจสอบ', open: 'รอทำ',
  current: 'ด่านนี้', missed: 'ไม่ได้ทำ', ahead: 'ยังไม่ถึง',
};

export default function Journey({ stops, today, size = 'lg', stamp = false }) {
  const last = stops[stops.length - 1]?.day || 119;
  // Fill the track up to "today" so the employee sees how far along they are.
  const reachedIdx = stops.reduce((acc, s, i) => (today >= s.day ? i : acc), -1);
  const fillPct = stops.length > 1
    ? Math.max(0, Math.min(100, reachedIdx < 0 ? 0 : reachedIdx === stops.length - 1 ? 100
      : (reachedIdx / (stops.length - 1)) * 100 + ((today - stops[reachedIdx].day) / (stops[reachedIdx + 1].day - stops[reachedIdx].day)) * (100 / (stops.length - 1))))
    : 0;
  return (
    <div className={`jr jr-${size}`} style={{ '--n': stops.length }} role="list" aria-label={`เส้นทางทดลองงาน ${last} วัน`}>
      <div className="jr-track"><div className="jr-fill" style={{ width: `${fillPct}%` }} /></div>
      {stops.map((s) => (
        <div key={s.day} role="listitem" className={`jr-stop is-${s.state} ${stamp && s.state === 'current' ? 'stamp' : ''}`}
          title={`${s.day} วัน: ${LABEL[s.state] || ''}`}>
          <span className="jr-dot">
            {s.state === 'passed' || (stamp && s.state === 'current') ? '✓' : s.state === 'failed' ? '!' : s.state === 'waiting' ? '…' : ''}
          </span>
          <span className="jr-day">{s.day}</span>
          {size === 'lg' && <span className="jr-cap">{LABEL[s.state]}</span>}
        </div>
      ))}
    </div>
  );
}

/** Map an assignment row to a journey state. */
export function stopState(a, day, today) {
  if (!a) return today > day + 7 ? 'missed' : 'ahead';
  if (a.status === 'graded') return a.passed ? 'passed' : 'failed';
  if (a.status === 'submitted') return 'waiting';
  if (a.status === 'expired') return 'missed';
  return 'open';
}
