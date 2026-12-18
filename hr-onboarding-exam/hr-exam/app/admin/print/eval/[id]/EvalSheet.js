import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/700.css';
import './print.css';
import { thDate } from '@/lib/util';
import { EVAL_STAGES, CRITERIA, COMMENT_ROLES, totalPercent } from '@/lib/evaluation';
import PrintBar from './PrintBar';


const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const n = (v) => (v === null || v === undefined ? '' : String(Number(v)));

function Field({ label, value, w }) {
  return <span className="pf-field"><span>{label}</span><span className="pf-fill" style={{ minWidth: w }}>{value}</span></span>;
}

function Lines({ text, rows }) {
  return <div className="pf-lines" style={{ minHeight: `calc(${rows} * var(--lh))` }}>{text}</div>;
}

function Sign() {
  return <div className="pf-sign"><div>ลงชื่อ<span className="pf-fill" /></div><div>วันที่<span className="pf-fill" /></div></div>;
}

function Box({ on, label }) {
  return <span className="pf-box"><span className={`pf-chk${on ? ' on' : ''}`}>{on ? '✓' : ''}</span>{label}</span>;
}

export default function EvalSheet({ emp, rows, company, formNo, stageParam }) {
  const ev = Object.fromEntries(rows.map((r) => [r.stage, r]));
  const stage = EVAL_STAGES.includes(Number(stageParam)) ? Number(stageParam) : (rows.at(-1)?.stage || 7);
  const cur = ev[stage] || { ratings: [], comments: {} };
  const pct = totalPercent(cur.ratings);
  const attRows = EVAL_STAGES.filter((s) => ev[s] || s === stage);
  const later = EVAL_STAGES.filter((s) => s !== 7);

  const footer = (page) => (
    <footer className="pf-foot"><span>{formNo}</span><span>หน้า {page}/2</span></footer>
  );

  return (
    <div className="pf-root">
      <PrintBar stages={EVAL_STAGES} stage={stage} id={emp.id} />

      {/* ---------- Page 1 ---------- */}
      <section className="pf-page">
        <header className="pf-company">{company}</header>
        <div className="pf-info">
          <Field label="ชื่อ-นามสกุล" value={emp.full_name} w="62mm" />
          <Field label="ชื่อเล่น" value={emp.nickname} w="24mm" />
          <Field label="ตำแหน่ง" value={emp.position} w="44mm" />
        </div>
        <div className="pf-info">
          <Field label="ฝ่าย" value={emp.department} w="44mm" />
          <Field label="วันเริ่มงาน" value={thDate(emp.start_date)} w="34mm" />
          <Field label="วันครบกำหนดทดลองงาน" value={thDate(addDays(emp.start_date, 118))} w="40mm" />
        </div>

        <table className="pf-t pf-main">
          <colgroup><col style={{ width: '53%' }} /><col /></colgroup>
          <tbody>
            <tr>
              <td className="pf-cell0">
                <table className="pf-t pf-inner">
                  <thead>
                    <tr><th colSpan={7} className="pf-hd pf-tall">สถิติการมาทำงานและความประพฤติ</th></tr>
                    <tr className="pf-hd2"><th>ครั้งที่</th><th>ระยะเวลา</th><th>ขาดงาน</th><th>ลากิจ</th><th>ลาป่วย</th><th>อื่นๆ</th><th>ใบเตือน (ใบ)</th></tr>
                  </thead>
                  <tbody>
                    {attRows.map((s, i) => {
                      const r = ev[s] || {};
                      return <tr key={s} className="pf-hd2"><td>{i + 1}.</td><td>{s} วัน</td><td>{n(r.absent)}</td><td>{n(r.personal)}</td><td>{n(r.sick)}</td><td>{n(r.other)}</td><td>{n(r.warnings)}</td></tr>;
                    })}
                  </tbody>
                </table>
                <div className="pf-notes">
                  <b>วัตถุประสงค์</b>
                  <ol>
                    <li>เพื่อประกอบการพิจารณาการปฏิบัติงานของพนักงาน</li>
                    <li>เพื่อประโยชน์อย่างอื่นในการบริหารงานบุคคล เช่น ประกอบการพิจารณาการกำหนดตำแหน่งที่สูงขึ้น เป็นต้น</li>
                    <li>เพื่อใช้เป็นแนวทางในการปรับปรุง พัฒนาความรู้ความสามารถ ทักษะ และคุณลักษณะส่วนบุคคลของพนักงานทั่วไป</li>
                  </ol>
                  <b>วิธีการประเมิน</b>
                  <ol>
                    <li>การประเมินผลให้แยกประเมินตามหัวข้อประเมิน และคิดคะแนนรวม</li>
                    <li>ประเมินผลในแต่ละหัวข้อโดยใส่เครื่องหมายถูกใส่คะแนนที่ประเมินในช่อง</li>
                    <li>รวมคะแนนแต่ละหัวข้อแล้วใส่ในช่องคะแนนรวมในการประเมินแต่ละครั้ง</li>
                    <li>ส่งแบบประเมินคืนให้บุคลากรที่รับผิดชอบด้านบุคคล เมื่อครบกำหนดส่งคืนแบบประเมิน</li>
                  </ol>
                  <b>ระดับผลการประเมิน</b>
                  <table className="pf-scale"><tbody>
                    <tr><td>5 คือ ดีมาก</td><td>=</td><td>100 คะแนน</td></tr>
                    <tr><td>4 คือ ดี</td><td>=</td><td>95 คะแนนขึ้นไป</td></tr>
                    <tr><td>3 คือ ปานกลาง</td><td>=</td><td>90 คะแนนขึ้นไป</td></tr>
                    <tr><td>2 คือ ต้องปรับปรุง (ผ่านเกณฑ์)</td><td>=</td><td>80 คะแนนขึ้นไป</td></tr>
                    <tr><td>1 คือ ไม่ผ่านเกณฑ์</td><td>=</td><td>ต่ำกว่า 80 คะแนน</td></tr>
                  </tbody></table>
                </div>
              </td>
              <td className="pf-cell0">
                <table className="pf-t pf-inner pf-crit">
                  <colgroup><col /><col className="pf-rc" /><col className="pf-rc" /><col className="pf-rc" /><col className="pf-rc" /><col className="pf-rc" /></colgroup>
                  <thead>
                    <tr className="pf-hd"><th className="pf-tall">รายงานประเมิน<div className="pf-sub">( ให้คะแนนโดยการเขียนเครื่องหมาย ✓ ลงในช่องระดับคะแนน )<br />ระยะ {stage} วัน</div></th>
                      {[5, 4, 3, 2, 1].map((x) => <th key={x}>{x}</th>)}</tr>
                  </thead>
                  <tbody>
                    {CRITERIA.map((c, i) => (
                      <tr key={i}><td className="pf-ct">{i + 1}.{c}</td>
                        {[5, 4, 3, 2, 1].map((x) => <td key={x} className="pf-mark">{Number(cur.ratings?.[i]) === x ? '✓' : ''}</td>)}</tr>
                    ))}
                    <tr><td className="pf-ct">คะแนนรวม (คะแนน 80% ขึ้นไปสามารถประเมินผลต่อได้)</td><td colSpan={5} className="pf-pct">{pct ?? ''} %</td></tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>

        <table className="pf-t pf-sum">
          <colgroup><col style={{ width: '34%' }} /><col style={{ width: '20%' }} /><col style={{ width: '20%' }} /><col /></colgroup>
          <thead><tr className="pf-hd"><th>สรุปการประเมิน/ลงชื่อผู้ประเมิน</th><th>ผู้บังคับบัญชาชั้นต้น</th><th>ผู้บังคับบัญชาสูงสุด</th><th>แผนกบุคคล/ธุรการ ฝ่ายบริหารสำนักงาน</th></tr></thead>
          <tbody><tr><td className="pf-res"><Box on={cur.result === 'fail'} label="ไม่ผ่าน" /><Box on={cur.result === 'continue'} label="ทดลองงานต่อ" /></td><td /><td /><td /></tr></tbody>
        </table>

        <table className="pf-t pf-com">
          <tbody><tr>
            {COMMENT_ROLES.map(([k, label]) => (
              <td key={k}><div className="pf-ch">{label}</div><Lines text={cur.comments?.[k]} rows={7} /><Sign /></td>
            ))}
          </tr></tbody>
        </table>
        <div className="pf-ack"><b><u>สำหรับพนักงาน</u></b> ลงชื่อรับทราบ<span className="pf-fill" style={{ flex: 1 }} />วันที่<span className="pf-fill" style={{ width: '45mm' }} /></div>
        {footer(1)}
      </section>

      {/* ---------- Page 2 ---------- */}
      <section className="pf-page">
        <header className="pf-company">{company}</header>
        <table className="pf-t pf-grid">
          <colgroup>{later.map((s) => <col key={s} style={{ width: '25%' }} />)}</colgroup>
          <thead><tr className="pf-hd">{later.map((s, i) => <th key={s}>การประเมินครั้งที่ {i + 1} ( {s} วัน )</th>)}</tr></thead>
          <tbody>
            {COMMENT_ROLES.map(([k, label]) => (
              <tr key={k}>
                {later.map((s) => (
                  <td key={s}><div className="pf-ch">{label}</div><Lines text={ev[s]?.comments?.[k]} rows={5} /><Sign /></td>
                ))}
              </tr>
            ))}
            <tr>{later.map((s) => <td key={s}><div className="pf-ch">สำหรับพนักงาน ลงนามรับทราบ</div><Sign /></td>)}</tr>
          </tbody>
        </table>
        {footer(2)}
      </section>
    </div>
  );
}
