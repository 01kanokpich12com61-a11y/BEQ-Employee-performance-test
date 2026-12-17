/**
 * Probation milestones as soft pills. stops: [{ day, state }]. stamp: mark 'current' as just sent.
 */
const LABEL = {
  passed: 'ผ่านแล้ว', failed: 'ยังไม่ผ่าน', waiting: 'รอ HR ตรวจ', open: 'รอทำ',
  current: 'ด่านนี้', missed: 'ไม่ได้ทำ', sent: 'ส่งแล้ว', ahead: '',
};

export default function StopChips({ stops, today = 0, stamp = false }) {
  return (
    <div className="sc-wrap">
      {today < 0 && <p className="sc-today">เริ่มงานในอีก <b>{-today}</b> วัน</p>}
      {today > 0 && <p className="sc-today">วันนี้เป็นวันที่ <b>{today}</b> ของการทดลองงาน</p>}
      <ul className="sc" aria-label="ด่านแบบทดสอบช่วงทดลองงาน">
        {stops.map((s, i) => {
          const st = stamp && s.state === 'current' ? 'sent' : s.state;
          return (
            <li key={s.day} className={`sc-i is-${st}`} style={{ '--i': i }}>
              {s.day === 1 ? <b>วันแรก</b> : <><b>{s.day}</b><span>{s.unit || 'วัน'}</span></>}
              {LABEL[st] && <small>{LABEL[st]}</small>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
