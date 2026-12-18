/**
 * Probation milestones as soft pills. stops: [{ day, state }]. stamp: mark 'current' as just sent.
 */
const LABEL = { open: 'รอทำ', missed: 'ไม่ได้ทำ' };
// Handed in (whatever the result): a check mark only. Employees don't see scores or pass/fail here.
const DONE = new Set(['passed', 'failed', 'waiting', 'sent']);
const Check = () => (
  <svg className="sc-check" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-label="ส่งแล้ว"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

export default function StopChips({ stops, today = 0, stamp = false }) {
  return (
    <div className="sc-wrap">
      {today < 0 && <p className="sc-today">เริ่มงานในอีก <b>{-today}</b> วัน</p>}
      {today > 0 && <p className="sc-today">วันนี้เป็นวันที่ <b>{today}</b> ของการทดลองงาน</p>}
      <ul className="sc" aria-label="ด่านแบบทดสอบช่วงทดลองงาน">
        {stops.map((s, i) => {
          const raw = stamp && s.state === 'current' ? 'sent' : s.state;
          const st = DONE.has(raw) ? 'done' : raw;
          return (
            <li key={s.day} className={`sc-i is-${st}`} style={{ '--i': i }}>
              {s.day === 1 ? <b>วันแรก</b> : <><b>{s.day}</b><span>{s.unit || 'วัน'}</span></>}
              {st === 'done' ? <Check /> : LABEL[st] && <small>{LABEL[st]}</small>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
