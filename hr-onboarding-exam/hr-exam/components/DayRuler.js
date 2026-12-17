/**
 * The 119-day ruler: one tick per day of probation, milestone days stand taller.
 * stops: [{ day, state }] (same shape as Journey). today: days since start (0 = first day).
 * stamp: mark the 'current' stop as just submitted.
 */
const LABEL = {
  passed: 'ผ่านแล้ว', failed: 'ยังไม่ผ่าน', waiting: 'รอ HR ตรวจ', open: 'รอทำ',
  current: 'ด่านนี้', missed: 'ไม่ได้ทำ', ahead: '',
};

export default function DayRuler({ stops, today = 0, stamp = false, showToday = true }) {
  const last = stops[stops.length - 1]?.day || 119;
  const byDay = Object.fromEntries(stops.map((s) => [s.day, s]));
  const pos = (d) => `${((d - 0.5) / last) * 100}%`;
  const t = Math.max(0, Math.min(last, today));
  return (
    <div className="dr" role="img" aria-label={`ช่วงทดลองงาน ${last} วัน${t ? ` ตอนนี้วันที่ ${t}` : ''}`}>
      {showToday && t > 0 && (
        <div className="dr-flag" style={{ left: pos(t) }}><span>วันนี้ · วันที่ {t}</span></div>
      )}
      <div className="dr-ticks" style={{ '--days': last }}>
        {Array.from({ length: last }, (_, i) => {
          const d = i + 1;
          const s = byDay[d];
          const cls = ['dr-t', s ? 'm' : '', d % 7 === 0 && !s ? 'w' : '', d <= t ? 'past' : '', d === t ? 'now' : '',
            s ? `is-${stamp && s.state === 'current' ? 'passed' : s.state}` : ''].filter(Boolean).join(' ');
          return <i key={d} className={cls} style={{ '--i': i }} />;
        })}
      </div>
      <div className="dr-labels">
        {stops.map((s) => {
          const st = stamp && s.state === 'current' ? 'sent' : s.state;
          const cap = st === 'sent' ? 'ส่งแล้ว' : LABEL[st];
          return (
            <span key={s.day} className={`dr-l is-${st}`} style={{ left: pos(s.day) }}>
              <b>{s.day}</b>{cap && <small>{cap}</small>}
            </span>
          );
        })}
      </div>
    </div>
  );
}
