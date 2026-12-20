/**
 * Probation milestones as one stepper along the progress line. stops: [{ day, state, unit }].
 * stamp: mark 'current' as just handed in. Employees never see scores or pass/fail here.
 */
const LABEL = { current: 'ทำตอนนี้', open: 'รอทำ', missed: 'ไม่ได้ทำ' };
const DONE = new Set(['passed', 'failed', 'waiting', 'sent']);
const Check = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

/** Where today sits on the line, 0–1, with the stops spaced evenly. */
function progress(days, today) {
  if (today <= 0 || days.length < 2) return 0;
  if (today >= days[days.length - 1]) return 1;
  let k = 0;
  while (k < days.length - 2 && today >= days[k + 1]) k++;
  const part = Math.max(0, Math.min(1, (today - days[k]) / (days[k + 1] - days[k])));
  return (k + part) / (days.length - 1);
}

export default function StopChips({ stops, today = 0, stamp = false }) {
  const list = stops.filter((s) => s.day < 100000);
  const p = progress(list.map((s) => s.day), today);
  return (
    <div className="sp">
      {today < 0 && <p className="sc-today">เริ่มงานในอีก <b>{-today}</b> วัน</p>}
      {today > 0 && <p className="sc-today">วันนี้เป็นวันที่ <b>{today}</b> ของการทดลองงาน</p>}
      <ol className="sp-track" style={{ '--n': list.length, '--p': p }} aria-label="ด่านแบบทดสอบช่วงทดลองงาน">
        <li className="sp-line" aria-hidden="true"><i /></li>
        {list.map((s, i) => {
          const raw = stamp && s.state === 'current' ? 'sent' : s.state;
          const st = DONE.has(raw) ? 'done' : raw;
          const name = s.day === 1 ? 'วันแรก' : `${s.day} ${s.unit || 'วัน'}`;
          return (
            <li key={s.day} className={`sp-i is-${st}`} style={{ '--i': i }} aria-label={`${name}${st === 'done' ? ' ส่งแล้ว' : LABEL[st] ? ` ${LABEL[st]}` : ''}`}>
              <span className="sp-dot">{st === 'done' ? <Check /> : st === 'missed' ? '!' : null}</span>
              <span className="sp-name">{s.day === 1 ? <b>วันแรก</b> : <><b>{s.day}</b><small>{s.unit || 'วัน'}</small></>}</span>
              {LABEL[st] && <em className="sp-tag">{LABEL[st]}</em>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
