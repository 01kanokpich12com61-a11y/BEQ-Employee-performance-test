import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/700.css';
import './beq.css';
import { EVAL_STAGES, CRITERIA, COMMENT_ROLES, ATTEND, totalPercent } from '@/lib/evaluation';
import PrintBar from './PrintBar';
import { entries, LEVEL_TH } from '@/lib/evalEntries';
import { withTitle } from '@/lib/util';

// Copies of the company's own forms (BEQ):
//   FM-HR-BEQ-6910-001  ใบประเมินพนักงานทดลองงาน ระยะ 7 วัน (1 page)
//   FM-HR-BEQ-6911-001  ใบประเมินพนักงานทดลองงาน 30 / 60 / 90 / 119 วัน (3 pages, all rounds side by side)
// Positions follow the original Word/PDF in points (A4 = 595 × 842 pt).
// Shown only on the sample print; real prints get a number issued per employee (see docNumbers in page.js).
export const FORMS = {
  7: { code: 'FM-HR-BEQ-6912-001', rev: 'Rev.07/12/2026' },
  30: { code: 'FM-HR-BEQ-7001-001', rev: 'Rev.31/12/2026' },
};

const LATER = EVAL_STAGES.filter((s) => s !== 7); // 30, 60, 90, 119
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const shortTh = (iso) => { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); return `${d} ${TH_M[m - 1]} ${String(y + 543).slice(-2)}`; };
const slashTh = (iso) => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${Number(y) + 543}`; };
const num = (v) => (v === null || v === undefined || v === '' ? '' : String(Number(v)));
const avg = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };

const Box = ({ on, children }) => (
  <span className="bq-opt"><span className={`bq-box${on ? ' on' : ''}`}>{on ? '✓' : ''}</span>{children}</span>
);
const Dots = ({ text, rows, lh }) => (
  <div className="bq-dots" style={{ '--lh': `${lh}pt`, height: `${rows * lh}pt` }}>{text}</div>
);
const sigDate = (iso) => (iso ? new Date(iso).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit' }) : '');
/** Drawn signature (from the evaluation steps) sitting on the dotted line, with its date. */
const SigImg = ({ sig, h = 20 }) => (sig?.img ? <img className="bq-sigimg" src={sig.img} alt="" style={{ height: `${h}pt` }} /> : null);
const Sign = ({ sig, h = 20 }) => (
  <div className="bq-sign"><div>ลงชื่อ<i><SigImg sig={sig} h={h} /></i></div><div>วันที่<i>{sigDate(sig?.at)}</i></div></div>
);
const ROLE_SIGN = { employee: 'employee', supervisor: 'supervisor', top: 'top', admin: 'admin' };

function Head() {
  return <img className="bq-logo" src="/form-header.jpg" alt="BEQ CO.,LTD. บริษัท บีอีคิว จำกัด" />;
}

function Info({ emp, end, top }) {
  return (
    <div className="bq-info" style={{ top: `${top}pt` }}>
      <div><b>ชื่อ-นามสกุล</b><span className="bq-f" style={{ width: '150pt', fontSize: withTitle(emp).length > 26 ? `${Math.max(0.7, 26 / withTitle(emp).length)}em` : undefined }}>{withTitle(emp)}</span>
        <b>ชื่อเล่น</b><span className="bq-f" style={{ width: '62pt' }}>{emp.nickname}</span>
        <b>ตำแหน่ง</b><span className="bq-f" style={{ flex: 1 }}>{emp.position}</span></div>
      <div><b>ฝ่าย</b><span className="bq-f" style={{ width: '110pt' }}>{emp.department}</span>
        <b>วันเริ่มงาน</b><span className="bq-f" style={{ width: '112pt' }}>{slashTh(emp.start_date)}</span>
        <b>วันครบกำหนดทดลองงาน</b><span className="bq-f" style={{ flex: 1 }}>{slashTh(end)}</span></div>
    </div>
  );
}

const Notes7 = () => (
  <div className="bq-notes">
    <b>วัตถุประสงค์</b>
    <ol><li>เพื่อใช้ประกอบการพิจารณาการปฏิบัติงานของพนักงาน</li>
      <li>เพื่อประโยชน์อย่างอื่นในการบริหารงานบุคคล เช่น ประกอบการพิจารณาการกำหนดตำแหน่งที่สูงขึ้น เป็นต้น</li>
      <li>เพื่อใช้เป็นแนวทางในการปรับปรุง พัฒนาความรู้ความสามารถ ทักษะ และคุณลักษณะส่วนบุคคลของพนักงานทั่วไป</li></ol>
    <Method />
  </div>
);
const Method = () => (
  <>
    <b>วิธีการประเมิน</b>
    <ol><li>การประเมินผลให้แยกประเมินตามหัวข้อประเมิน และคิดคะแนนรวม</li>
      <li>ประเมินผลในแต่ละหัวข้อโดยใส่เครื่องหมายถูกใส่คะแนนที่ประเมินในช่อง</li>
      <li>รวมคะแนนแต่ละหัวข้อแล้วใส่ในช่องคะแนนรวมในการประเมินแต่ละครั้ง</li>
      <li>ส่งแบบประเมินคืนให้บุคลากรที่รับผิดชอบด้านบุคคล เมื่อครบกำหนดส่งคืนแบบประเมิน</li></ol>
    <b>ระดับผลการประเมิน</b>
    <table className="bq-scale"><tbody>
      <tr><td>5 คือ ดีมาก</td><td>=</td><td>100 คะแนน</td></tr>
      <tr><td>4 คือ ดี</td><td>=</td><td>95 คะแนนขึ้นไป</td></tr>
      <tr><td>3 คือ ปานกลาง</td><td>=</td><td>90 คะแนนขึ้นไป</td></tr>
      <tr><td>2 คือ ต้องปรับปรุง (ผ่านเกณฑ์)</td><td>=</td><td>80 คะแนนขึ้นไป</td></tr>
      <tr><td>1 คือ ไม่ผ่านเกณฑ์</td><td>=</td><td>ต่ำกว่า 80 คะแนน</td></tr>
    </tbody></table>
  </>
);

function Foot({ form, page, pages, stacked }) {
  return stacked
    ? <footer className="bq-foot"><span>{form.code}<br />{form.rev}</span><span>หน้า{page}/{pages}</span></footer>
    : <footer className="bq-foot"><span>{form.code} {form.rev}</span><span>หน้า{page}/{pages}</span></footer>;
}

/* ---------- one round on one page, laid out like ระยะ 7 วัน (FM-HR-BEQ-6910-001); used for every round ---------- */
function Single({ emp, end, ev, form, stage = 7 }) {
  const cur = ev[stage] || { ratings: [], comments: {} };
  const pct = totalPercent(cur.ratings);
  // หัวหน้าชั้นต้น and ชั้นสูงสุด both scored: compared on an attached page
  // each head's own scores (several heads at a level each get a column)
  const sets = ['supervisor', 'top'].flatMap((lv) => entries(cur, lv).filter((x) => Array.isArray(x.ratings)).map((x) => [x.key, LEVEL_TH[lv], x]));
  const colW = sets.length > 4 ? Math.floor(330 / sets.length) : 82;
  const coo = cur.signs?.coo || cur.signs?.ceo;
  const pages = sets.length >= 2 || coo ? 2 : 1;
  return (
    <>
    <section className="bq-page">
      <Head />
      <h1 className="bq-title" style={{ top: '64pt' }}>ใบประเมินพนักงานทดลองงาน ระยะ {stage} วัน{stage > 119 ? ' (ยืดทดลองงาน)' : ''}</h1>
      <Info emp={emp} end={end} top={91} />
      <table className="bq-t" style={{ top: '143pt', left: '21pt', width: '553pt' }}>
        <colgroup><col style={{ width: '291pt' }} /><col /></colgroup>
        <tbody><tr>
          <td className="bq-0">
            <table className="bq-in">
              <colgroup>{[34, 49, 42, 35, 37, 32, 62].map((w, i) => <col key={i} style={{ width: `${w}pt` }} />)}</colgroup>
              <tbody>
                <tr><th colSpan={7} className="bq-hd" style={{ height: '38pt' }}>สถิติการมาทำงานและความประพฤติ</th></tr>
                <tr className="bq-c" style={{ height: '24pt' }}><th>ครั้งที่</th><th>ระยะเวลา</th>{ATTEND.map(([k, l]) => <th key={k}>{l}</th>)}</tr>
                <tr className="bq-c" style={{ height: '24pt' }}><td>{EVAL_STAGES.indexOf(stage) + 1 || EVAL_STAGES.length + 1}.</td><td>{stage} วัน</td>{ATTEND.map(([k]) => <td key={k}>{num(cur[k])}</td>)}</tr>
              </tbody>
            </table>
            <Notes7 />
          </td>
          <td className="bq-0">
            <table className="bq-in">
              <colgroup><col />{[0, 1, 2, 3, 4].map((i) => <col key={i} style={{ width: '14.2pt' }} />)}</colgroup>
              <tbody>
                <tr className="bq-hd" style={{ height: '38pt' }}><th className="bq-rh">รายงานประเมิน<div>( ให้คะแนนโดยการเขียนเครื่องหมาย ✓ ลงในช่องระดับคะแนน )</div></th>
                  {[5, 4, 3, 2, 1].map((x) => <th key={x}>{x}</th>)}</tr>
                {CRITERIA.map((c, i) => (
                  <tr key={i} style={{ height: i === 4 ? '27pt' : i === 7 ? '29pt' : i === 8 ? '26pt' : '24pt' }}>
                    <td className="bq-crit">{i + 1}.{c}</td>
                    {[5, 4, 3, 2, 1].map((x) => <td key={x} className="bq-mk">{Number(cur.ratings?.[i]) === x ? '✓' : ''}</td>)}
                  </tr>
                ))}
                <tr style={{ height: '24pt' }}><td className="bq-crit">คะแนนรวม (คะแนน 80% ขึ้นไปสามารถประเมินผลต่อได้)</td><td colSpan={5} className="bq-pct">{pct ?? ''} %</td></tr>
              </tbody>
            </table>
          </td>
        </tr></tbody>
      </table>

      <table className="bq-t bq-fixed" style={{ top: '457pt', left: '21pt', width: '553pt' }}>
        <colgroup><col style={{ width: '229pt' }} /><col style={{ width: '97pt' }} /><col style={{ width: '85pt' }} /><col /></colgroup>
        <tbody>
          <tr className="bq-hd" style={{ height: '55pt' }}><th>สรุปการประเมิน/ลงชื่อผู้ประเมิน</th><th>ผู้บังคับบัญชาชั้นต้น</th><th>ผู้บังคับบัญชาชั้นสูงสุด</th><th>แผนกบุคคล/ธุรการ/ฝ่ายบริหารสำนักงาน</th></tr>
          <tr style={{ height: '26pt' }}><td className="bq-res">{stage >= 60 && <Box on={cur.result === 'pass'}>ผ่าน</Box>}<Box on={cur.result === 'fail'}>ไม่ผ่าน</Box><Box on={cur.result === 'continue'}>ทดลองงานต่อ</Box></td>
            {['supervisor', 'top', 'admin'].map((k) => <td key={k} className="bq-sc"><SigImg sig={cur.signs?.[k]} h={18} /></td>)}</tr>
        </tbody>
      </table>

      <table className="bq-t bq-fixed bq-com" style={{ top: '538pt', left: '21pt', width: '553pt' }}>
        <tbody><tr style={{ height: '157pt' }}>
          {COMMENT_ROLES.map(([k, label]) => (
            <td key={k}><div className="bq-ch">{label}</div><Dots text={cur.comments?.[k]} rows={5} lh={17.5} /><Sign sig={cur.signs?.[ROLE_SIGN[k]]} /></td>
          ))}
        </tr>
          <tr style={{ height: '25pt' }}><td colSpan={4}><div className="bq-ack"><b><u>สำหรับพนักงาน</u></b><span>ลงชื่อรับทราบ</span><span style={{ flex: 3 }}>ลงชื่อ<i><SigImg sig={cur.signs?.ack || cur.signs?.ack2 || cur.signs?.ack1} h={16} /></i></span><span style={{ flex: 1.3 }}>วันที่<i>{sigDate((cur.signs?.ack || cur.signs?.ack2 || cur.signs?.ack1)?.at)}</i></span></div></td></tr>
        </tbody>
      </table>
      <Foot form={form} page={1} pages={pages} stacked />
    </section>
    {pages === 2 && (
      <section className="bq-page">
        <Head />
        <h1 className="bq-title" style={{ top: '64pt' }}>เอกสารแนบ: {sets.length >= 2 ? 'คะแนนจากผู้ประเมินแต่ละคน และ' : ''}ผลการพิจารณา ระยะ {stage} วัน</h1>
        <Info emp={emp} end={end} top={91} />
        {sets.length >= 2 && <table className="bq-t bq-fixed bq-cmp" style={{ top: '143pt', left: '21pt', width: '553pt' }}>
          <colgroup><col style={{ width: '30pt' }} /><col />{sets.map(([k]) => <col key={k} style={{ width: `${colW}pt` }} />)}</colgroup>
          <tbody>
            <tr className="bq-hd" style={{ height: '30pt' }}><th>ลำดับ</th><th>รายงานประเมิน</th>{sets.map(([k, l, x]) => <th key={k}>{l}{sets.filter((y) => y[1] === l).length > 1 && x.sign?.name ? <><br /><small>{x.sign.name}</small></> : null}</th>)}</tr>
            {CRITERIA.map((c, i) => (
              <tr key={i} style={{ height: '21pt' }}><td className="bq-n">{i + 1}</td><td className="bq-crit">{c}</td>
                {sets.map(([k, , x]) => <td key={k} className="bq-mk">{x.ratings[i]}</td>)}</tr>
            ))}
            <tr style={{ height: '24pt' }}><td colSpan={2} className="bq-crit bq-mid"><b>คะแนนรวม</b></td>{sets.map(([k, , x]) => <td key={k} className="bq-pct" style={{ textAlign: 'center' }}>{totalPercent(x.ratings)} %</td>)}</tr>
            <tr style={{ height: '24pt' }}><td colSpan={2} className="bq-crit bq-mid">ผลการประเมิน</td>{sets.map(([k, , x]) => <td key={k} className="bq-mid">{RESULT_TH[x.result] || ''}</td>)}</tr>
            <tr style={{ height: '112pt' }}><td colSpan={2} className="bq-crit bq-mid">ความเห็นและลงชื่อ</td>{sets.map(([k, , x]) => (
              <td key={k} className="bq-cmpcom"><div className="bq-cmptext">{x.comment || ''}</div><div className="bq-cmpsig"><SigImg sig={x.sign} h={20} /><div className="bq-cmpname">{x.sign?.name || ''}{x.sign?.at ? <><br />{sigDate(x.sign.at)}</> : null}</div></div></td>
            ))}</tr>
          </tbody>
        </table>}
        {sets.length >= 2 && <p className="bq-cmpnote" style={{ top: '548pt' }}>คะแนนที่พิมพ์ในแบบประเมินหน้า 1 คือคะแนนของหัวหน้าชั้นสูงสุด (หรือหัวหน้าชั้นต้น ถ้าไม่มีหัวหน้าชั้นสูงสุด) · ถ้ามีหลายคน ใช้ค่าเฉลี่ยของแต่ละข้อ ปัดเป็นจำนวนเต็ม</p>}
        <Decision top={sets.length >= 2 ? 574 : 143} stage={stage} ev={cur} />
        <Foot form={form} page={2} pages={2} stacked />
      </section>
    )}
    </>
  );
}
const RESULT_TH = { pass: 'ผ่าน', continue: 'ทดลองงานต่อ', fail: 'ไม่ผ่าน' };

/** COO's final decision for one round, with HR's review signature: on the attached page of the single-round form. */
function Decision({ top, stage, ev }) {
  const coo = ev.signs?.coo, hr = ev.signs?.admin, ceo = ev.signs?.ceo;
  return (
    <table className="bq-t bq-fixed bq-dec" style={{ top: `${top}pt`, left: '21pt', width: '553pt' }}>
      <colgroup><col style={{ width: '26%' }} /><col style={{ width: '37%' }} /><col /></colgroup>
      <tbody>
        <tr className="bq-hd" style={{ height: '24pt' }}><th>ตรวจทานโดย แผนกบุคคล/ฝ่ายบริหารสำนักงาน</th><th>ความเห็นของ CEO</th><th>ผลการพิจารณาของผู้มีอำนาจอนุมัติ (COO)</th></tr>
        <tr style={{ height: '110pt' }}>
          <td><Sign sig={hr} h={22} /><div className="bq-decname">{hr?.name ? `( ${hr.name} )` : ''}</div></td>
          <td>{ev.comments?.ceo ? <div className="bq-decnote">{ev.comments.ceo}</div> : null}<Sign sig={ceo} h={22} /><div className="bq-decname">{ceo?.name ? `( ${ceo.name} )` : ''}</div></td>
          <td>
            <div className="bq-res" style={{ textAlign: 'left', marginBottom: '8pt' }}>ระยะ {stage} วัน&nbsp;&nbsp;
              {stage >= 60 && <Box on={ev.results?.coo === 'pass'}>ผ่าน</Box>}<Box on={ev.results?.coo === 'fail'}>ไม่ผ่าน</Box><Box on={ev.results?.coo === 'continue'}>ทดลองงานต่อ</Box></div>
            {ev.comments?.coo ? <div className="bq-decnote">หมายเหตุ: {ev.comments.coo}</div> : null}
            <Sign sig={coo} h={22} /><div className="bq-decname">{coo?.name ? `( ${coo.name} )` : ''}</div>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/* ---------------- 30 / 60 / 90 / 119 วัน (FM-HR-BEQ-6911-001) ---------------- */
function Later({ emp, end, ev, dates, form, stages = LATER }) {
  const all = stages.length === 5; // รวม 7–119 วันในใบเดียว
  const pcts = stages.map((s) => totalPercent(ev[s]?.ratings));
  const labelW = all ? 168 : 242;
  const lastCoo = [...stages].reverse().find((s) => ev[s]?.signs?.coo);
  const lastCeo = [...stages].reverse().find((s) => ev[s]?.signs?.ceo);
  const attH = all ? [27, 27, 27, 27, 28] : [33, 28, 33, 34];
  const res = (s) => ev[s]?.result;
  return (
    <>
      <section className="bq-page">
        <Head />
        <h1 className="bq-title" style={{ top: '64pt' }}>ใบประเมินพนักงานทดลองงาน{all ? ' (ระยะ 7 – 119 วัน)' : ''}</h1>
        <Info emp={emp} end={end} top={82} />

        <table className="bq-t" style={{ top: '117pt', left: '21pt', width: '287pt' }}>
          <colgroup>{[34, 49, 42, 34, 32, 37, 59].map((w, i) => <col key={i} style={{ width: `${w}pt` }} />)}</colgroup>
          <tbody>
            <tr><th colSpan={7} className="bq-hd" style={{ height: '37pt' }}>สถิติการมาทำงานและความประพฤติ</th></tr>
            <tr className="bq-c" style={{ height: '27pt' }}><th>ครั้งที่</th><th>ระยะเวลา</th>{ATTEND.map(([k, l]) => <th key={k}>{l}</th>)}</tr>
            {stages.map((s, i) => (
              <tr key={s} className="bq-c" style={{ height: `${attH[i]}pt` }}>
                <td>{i + 1}.</td><td>{s} วัน</td>{ATTEND.map(([k]) => <td key={k}>{num(ev[s]?.[k])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <table className="bq-t" style={{ top: '117pt', left: '308pt', width: '259pt' }}>
          <tbody>
            <tr><th className="bq-hd" style={{ height: '37pt' }}>คำชี้แจง</th></tr>
            <tr style={{ height: all ? '163pt' : '155pt' }}><td className="bq-notes bq-notes-s">
              <b>วัตถุประสงค์</b>
              <ol><li>เพื่อใช้ประกอบการพิจารณาปรับเงินเดือนประจำปี การจ่ายเงินค่าตอบแทนพิเศษ การเปลี่ยนสัญญา หรือการต่อสัญญาปฏิบัติงานของพนักงานทั่วไป</li>
                <li>เพื่อประโยชน์อย่างอื่นในการบริหารงานบุคคล เช่น ประกอบการพิจารณาการกำหนดตำแหน่งที่สูงขึ้น เป็นต้น</li>
                <li>เพื่อใช้เป็นแนวทางในการปรับปรุง พัฒนาความรู้ความสามารถ ทักษะและคุณลักษณะส่วนบุคคลของพนักงานทั่วไป</li></ol>
              <Method />
            </td></tr>
          </tbody>
        </table>

        <table className="bq-t bq-fixed bq-rate" style={{ top: all ? '319pt' : '311pt', left: '22pt', width: '545pt' }}>
          <colgroup><col style={{ width: '30pt' }} /><col style={{ width: `${labelW}pt` }} />{Array.from({ length: stages.length * 5 }, (_, i) => <col key={i} />)}</colgroup>
          <tbody>
            <tr className="bq-hd" style={{ height: '19pt' }}>
              <th rowSpan={3}>ลำดับ</th>
              <th rowSpan={3} className="bq-rh">รายงานประเมิน<div>( ให้คะแนนโดยการเขียนเครื่องหมาย ✓ ลงในช่องระดับคะแนน )</div></th>
              {stages.map((s, i) => <th key={s} colSpan={5}>{all ? `ระยะ ${s} วัน` : `ครั้งที่ ${i + 1} (${s} วัน)`}</th>)}
            </tr>
            <tr className="bq-hd" style={{ height: '20pt' }}>{stages.map((s) => <th key={s} colSpan={5} className="bq-date">{shortTh(dates[s])}</th>)}</tr>
            <tr className="bq-hd bq-dig" style={{ height: '19pt' }}>{stages.flatMap((s) => [5, 4, 3, 2, 1].map((x) => <th key={`${s}${x}`}>{x}</th>))}</tr>
            {CRITERIA.map((c, i) => (
              <tr key={i} style={{ height: '18.8pt' }}>
                <td className="bq-n">{i + 1}</td><td className="bq-crit">{c}</td>
                {stages.flatMap((s) => [5, 4, 3, 2, 1].map((x) => <td key={`${s}${x}`} className="bq-mk">{Number(ev[s]?.ratings?.[i]) === x ? '✓' : ''}</td>))}
              </tr>
            ))}
            <tr style={{ height: '18.8pt' }}><td colSpan={2} className="bq-crit bq-mid">คะแนนรวม (คะแนน 80% ขึ้นไปสามารถประเมินผลต่อได้)</td>
              {pcts.map((p, i) => <td key={i} colSpan={5} className="bq-pct">{p ?? ''} %</td>)}</tr>
            <tr style={{ height: '18.8pt' }}><td colSpan={2} className="bq-crit bq-mid">คะแนนเฉลี่ย</td>
              {all
                ? <td colSpan={25} className="bq-pct">{avg(pcts) ?? ''} %</td>
                : <><td colSpan={10} className="bq-pct">{avg(pcts.slice(0, 2)) ?? ''} %</td><td colSpan={10} className="bq-pct">{avg(pcts.slice(2)) ?? ''} %</td></>}</tr>
          </tbody>
        </table>

        <table className="bq-t bq-fixed" style={{ top: all ? '605pt' : '594pt', left: '22pt', width: '545pt' }}>
          <colgroup><col style={{ width: '196pt' }} /><col style={{ width: '115pt' }} /><col style={{ width: '120pt' }} /><col /></colgroup>
          <tbody>
            <tr className="bq-hd" style={{ height: all ? '34pt' : '40pt' }}><th>สรุปการประเมิน/ลงชื่อผู้ประเมิน</th>
              <th>ผู้บังคับบัญชาชั้นต้น<div className="bq-fn">(ลงนาม)</div></th><th>ผู้บังคับบัญชาชั้นสูงสุด<div className="bq-fn">(ลงนาม)</div></th>
              <th>แผนกบุคคล/ธุรการ/ฝ่ายบริหารสำนักงาน<div className="bq-fn">(ลงนาม)</div></th></tr>
            {stages.map((s) => (
              <tr key={s} style={{ height: all ? '23pt' : '24.4pt' }}>
                <td className="bq-res bq-left"><span className="bq-rl">ระยะ {s} วัน</span>
                  {s >= 60 && <Box on={res(s) === 'pass'}>ผ่าน</Box>}
                  <Box on={res(s) === 'fail'}>ไม่ผ่าน</Box><Box on={res(s) === 'continue'}>ทดลองงานต่อ</Box></td>
                {['supervisor', 'top', 'admin'].map((k) => <td key={k} className="bq-sc"><SigImg sig={ev[s]?.signs?.[k]} h={16} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <Foot form={form} page={1} pages={3} />
      </section>

      <section className="bq-page">
        <Head />
        <table className="bq-t bq-fixed bq-com" style={{ top: '65pt', left: '28pt', width: '539pt' }}>
          <colgroup>{stages.map((s) => <col key={s} />)}</colgroup>
          <tbody>
            <tr className="bq-hd" style={{ height: '34pt' }}>{stages.map((s, i) => <th key={s}>{all ? `การประเมินระยะ ${s} วัน` : `การประเมินครั้งที่ ${i + 1} ( ${s} วัน )`}</th>)}</tr>
            {COMMENT_ROLES.map(([k, label]) => (
              <tr key={k} style={{ height: k === 'admin' ? '122pt' : '157pt' }}>
                {stages.map((s) => (
                  <td key={s}><div className="bq-ch">{label}</div><Dots text={ev[s]?.comments?.[k]} rows={k === 'admin' ? 3 : 5} lh={19.5} /><Sign sig={ev[s]?.signs?.[ROLE_SIGN[k]]} /></td>
                ))}
              </tr>
            ))}
            <tr style={{ height: '66pt' }}>{stages.map((s) => <td key={s}><div className="bq-ch">สำหรับพนักงาน ลงนามรับทราบ</div><Sign sig={ev[s]?.signs?.ack || ev[s]?.signs?.ack2 || ev[s]?.signs?.ack1} h={12} /></td>)}</tr>
          </tbody>
        </table>
        <Foot form={form} page={2} pages={3} />
      </section>

      <section className="bq-page">
        <Head />
        <div className="bq-hr3" style={{ top: '65pt', left: '28pt', width: '539pt' }}>
          <div className="bq-p3" style={{ height: '189pt' }}>
            <b><u>สำหรับแผนกบุคคล/ฝ่ายบริหารสำนักงาน</u></b>
            <p><Box>บรรจุ ไม่เพิ่มค่าจ้าง</Box> เหตุผล<i style={{ flex: 2 }} />วันที่มีผล<i style={{ flex: 1.4 }} /></p>
            <p><Box>บรรจุ เพิ่มค่าจ้าง</Box></p>
            <p>เหตุผล<i style={{ flex: 2 }} />วันที่มีผล<i style={{ flex: 2 }} />จากค่าจ้าง<i style={{ flex: 1 }} />บาท</p>
            <p>ค่าอื่นๆ<i />จำนวน<i />บาท ค่าอื่นๆ<i />จำนวน<i />บาท</p>
            <p>เป็นค่าจ้าง<i />บาท ค่าอื่นๆ<i />จำนวน<i />บาท ค่าอื่นๆ<i />จำนวน<i />บาท</p>
            <p><Box>เลื่อนระยะเวลาทดลองงาน</Box> ครบกำหนดวันที่<i style={{ flex: 1.4 }} />เหตุผล<i style={{ flex: 2 }} /></p>
            <p><Box>ไม่บรรจุ</Box> เหตุผล<i style={{ flex: 2 }} />วันที่มีผล<i style={{ flex: 1.6 }} /></p>
            <p>ลงชื่อ<i style={{ flex: 2 }} />ตำแหน่ง<i style={{ flex: 1.4 }} />วันที่<i style={{ flex: 1 }} /></p>
          </div>
          <div className="bq-p3" style={{ height: '111pt' }}>
            <b><u>สำหรับผู้มีอำนาจอนุมัติ</u></b>
            <p><Box>อนุมัติ</Box> ความคิดเห็นเพิ่มเติม<i>{lastCoo ? `ผลการประเมินระยะ ${lastCoo} วัน: ${RESULT_TH[ev[lastCoo].results?.coo] || ''}${ev[lastCoo].comments?.coo ? ` · ${ev[lastCoo].comments.coo}` : ''}` : ''}</i></p>
            <p><Box>ไม่อนุมัติ</Box></p>
            <p>ความเห็น CEO<i style={{ flex: 3, textAlign: 'left' }}>{lastCeo ? ev[lastCeo].comments?.ceo || '' : ''}</i>ลงชื่อ<i style={{ flex: 1.2 }}><SigImg sig={lastCeo && ev[lastCeo].signs?.ceo} h={16} /></i></p>
            <p>ลงชื่อ<i style={{ flex: 2 }}><SigImg sig={lastCoo && ev[lastCoo].signs?.coo} h={18} /></i>ตำแหน่ง<i style={{ flex: 1.4 }}>{lastCoo ? 'COO' : ''}</i>วันที่<i style={{ flex: 1 }}>{lastCoo ? sigDate(ev[lastCoo].signs.coo.at) : ''}</i></p>
          </div>
        </div>
        <Foot form={form} page={3} pages={3} />
      </section>
    </>
  );
}

/** ?stage=7 / 30 / 60 / 90 / 119 → that round alone; later → 30–119 on one sheet; all → 7–119 on one sheet. */
export function pickForm(stageParam, latest = 7, extra = []) {
  if (stageParam === 'all' || stageParam === 'later') return stageParam;
  const n = Number(stageParam);
  return EVAL_STAGES.includes(n) || extra.includes(n) ? n : latest;
}

export default function BeqSheet({ emp, rows, stageParam, dates, end, usingForm = false, docs = {}, extra = [] }) {
  const ev = Object.fromEntries(rows.map((r) => [r.stage, r]));
  const latest = rows.at(-1)?.stage || 7;
  const which = pickForm(stageParam, latest, extra);
  return (
    <div className="pf-root bq-root">
      <PrintBar id={emp.id} which={which} usingForm={usingForm} extra={extra} />
      {which === 'all' ? <Later emp={emp} end={end} ev={ev} dates={dates} form={docs.all || FORMS[7]} stages={EVAL_STAGES} />
        : which === 'later' ? <Later emp={emp} end={end} ev={ev} dates={dates} form={docs.later || FORMS[30]} />
          : <Single emp={emp} end={end} ev={ev} stage={which} form={docs[which] || FORMS[7]} />}
    </div>
  );
}
