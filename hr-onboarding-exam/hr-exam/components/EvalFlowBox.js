'use client';
import { useEffect, useState } from 'react';
import { CRITERIA } from '@/lib/evaluation';
import SignaturePad from './SignaturePad';

const RESULTS = { pass: 'ผ่าน', continue: 'ทดลองงานต่อ', fail: 'ไม่ผ่าน' };
const SCALE = { 5: 'ดีมาก', 4: 'ดี', 3: 'ปานกลาง', 2: 'ต้องปรับปรุง', 1: 'ไม่ผ่านเกณฑ์' };

/**
 * After the exam: the employee's part of the probation evaluation, on the same link.
 * self → write your comment and sign; ack → once everyone has evaluated and the COO has decided, read it all and sign; else the status.
 */
export default function EvalFlowBox({ token }) {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const [comment, setComment] = useState('');
  const [sign, setSign] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState('');

  async function load() {
    try {
      const r = await fetch(`/api/exam/${token}/eval`, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok || j.ok === false) throw new Error(j.error || 'โหลดแบบประเมินไม่สำเร็จ');
      setSt(j); if (j.flow === 'self' && j.comment) setComment(j.comment);
    } catch (e) { setErr(e.message); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [token]);

  async function send(action) {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/exam/${token}/eval`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, comment, sign }) });
      const j = await r.json();
      if (!r.ok || j.ok === false) throw new Error(j.error || 'ส่งไม่สำเร็จ ลองอีกครั้ง');
      setSent(action === 'self' ? 'ส่งความเห็นแล้ว ระบบส่งต่อให้หัวหน้าประเมินต่อ' : 'เซ็นรับทราบแล้ว ขอบคุณค่ะ');
      setSign(''); await load();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  if (!st) return err ? <div className="ef-box"><p className="ec-err">{err}</p></div> : null;
  if (!st.flow) return null;

  return (
    <div className="ef-box">
      <div className="ef-head">
        <b>แบบประเมินทดลองงาน ระยะ {st.stage} วัน</b>
        <ol className="ef-steps">{st.steps.map((s) => <li key={s.key} className={s.done ? 'done' : s.key === st.flow ? 'cur' : ''}>{s.label}</li>)}</ol>
      </div>
      {sent && <p className="ef-ok">✓ {sent}</p>}

      {st.flow === 'self' && (
        <>
          <p className="ec-hint">เขียนความเห็นของคุณ แล้วเซ็นชื่อ จากนั้นหัวหน้าจะเป็นผู้ให้คะแนนและประเมินต่อ</p>
          <label htmlFor="ef-text" className="ec-label">ความเห็นสำหรับพนักงาน</label>
          <textarea id="ef-text" rows={5} maxLength={1500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="ช่วงที่ผ่านมาได้เรียนรู้อะไร ติดขัดตรงไหน หรืออยากให้ช่วยเรื่องอะไร" />
          <SignaturePad onChange={setSign} label="ลายเซ็นพนักงาน" />
          {err && <p className="ec-err">{err}</p>}
          <button type="button" className="xbtn primary wide" disabled={busy || !comment.trim() || !sign} onClick={() => send('self')}>
            {busy ? 'กำลังส่ง…' : !comment.trim() ? 'เขียนความเห็นก่อนส่ง' : !sign ? 'เซ็นชื่อก่อนส่ง' : 'ส่งความเห็นและลายเซ็น'}
          </button>
        </>
      )}

      {['ack', 'ack1', 'ack2'].includes(st.flow) && (
        <>
          <p className="ec-hint">{st.flow === 'ack' ? 'หัวหน้าและผู้บริหารประเมินครบแล้ว อ่านผลแล้วกรุณาเซ็นรับทราบ' : 'หัวหน้าประเมินคุณแล้ว อ่านแล้วกรุณาเซ็นรับทราบ'}</p>
          {st.final && <p className="ef-res ef-final">ผลการประเมินระยะ {st.stage} วัน: <b>{RESULTS[st.final]}</b></p>}
          <Reviews list={st.reviews} />
          <SignaturePad onChange={setSign} label="ลายเซ็นพนักงาน (รับทราบ)" />
          {err && <p className="ec-err">{err}</p>}
          <button type="button" className="xbtn primary wide" disabled={busy || !sign} onClick={() => send('ack')}>{busy ? 'กำลังส่ง…' : sign ? 'เซ็นรับทราบ' : 'เซ็นชื่อก่อนส่ง'}</button>
        </>
      )}

      {st.flow === 'done' && (
        <>
          <p className="ef-wait">การประเมินรอบนี้ครบทุกขั้นแล้ว</p>
          {st.final && <p className="ef-res ef-final">ผลการประเมินระยะ {st.stage} วัน: <b>{RESULTS[st.final]}</b></p>}
          <Reviews list={st.reviews} />
        </>
      )}

      {!['self', 'ack', 'ack1', 'ack2', 'done'].includes(st.flow) && (
        <p className="ef-wait">ตอนนี้: {st.label} · เมื่อทุกคนประเมินเสร็จ ระบบจะแจ้งทาง LINE ให้เปิดดูผลและเซ็นรับทราบ</p>
      )}
    </div>
  );
}

function Reviews({ list }) {
  if (!list?.length) return null;
  return list.map((r, n) => (
    <div key={n} className="ef-rev">
      <p className="ef-who"><b>{r.who}</b>{r.by ? ` · ${r.by}` : ''}</p>
      {r.ratings && (
        <ol className="ef-crit ef-read">
          {CRITERIA.map((c, i) => <li key={i}><span>{c}</span><span className="ef-score"><b>{r.ratings[i]}</b> <span className="ef-scale">{SCALE[r.ratings[i]]}</span></span></li>)}
        </ol>
      )}
      {r.result && <p className="ef-res">{r.ratings ? 'ผลการประเมิน' : 'ผลการพิจารณา'}: <b>{RESULTS[r.result]}</b></p>}
      {r.comment && <blockquote className="ef-quote">{r.comment}</blockquote>}
    </div>
  ));
}
