/** The evaluation's steps as a numbered timeline: done ✓, current highlighted, the rest waiting. */
const WHO = { self: 'พนักงาน', sup1: 'หัวหน้าชั้นต้น', sup2: 'หัวหน้าชั้นสูงสุด', hr: 'HR', ceo: 'CEO', coo: 'COO', ack: 'พนักงาน', ack1: 'พนักงาน', ack2: 'พนักงาน' };
const DOES = { self: 'เขียนความเห็นและเซ็น', sup1: 'ให้คะแนนและความเห็น', sup2: 'ให้คะแนนและความเห็น', hr: 'ตรวจทานและเซ็น', ceo: 'ให้ความเห็นและเซ็น', coo: 'พิจารณาผลและเซ็น', ack: 'เซ็นรับทราบผล', ack1: 'เซ็นรับทราบ (ชั้นต้น)', ack2: 'เซ็นรับทราบ (ชั้นสูงสุด)' };

export default function FlowSteps({ steps, current, wide = false }) {
  return (
    <ol className={`fs${wide ? ' fs-wide' : ''}`}>
      {steps.map((s, i) => {
        const st = s.done ? 'done' : s.key === current ? 'cur' : 'todo';
        return (
          <li key={s.key} className={`fs-${st}`} aria-current={st === 'cur' ? 'step' : undefined}>
            <span className="fs-dot" aria-hidden="true">
              {st === 'done' ? <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : i + 1}
            </span>
            <span className="fs-txt">
              <b>{WHO[s.key] || s.label}</b>
              <small>{DOES[s.key] || s.label}</small>
              {st === 'cur' && <em>ขั้นตอนตอนนี้</em>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
