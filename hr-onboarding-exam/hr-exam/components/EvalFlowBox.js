'use client';
import { useEffect, useState } from 'react';
import { CRITERIA } from '@/lib/evaluation';
import SignaturePad from './SignaturePad';

const RESULTS = { pass: 'ผ่าน', continue: 'ทดลองงานต่อ', fail: 'ไม่ผ่าน' };
const SCALE = { 5: 'ดีมาก', 4: 'ดี', 3: 'ปานกลาง', 2: 'ต้องปรับปรุง', 1: 'ไม่ผ่านเกณฑ์' };

/**
 * After the exam: the employee's part of the probation evaluation, on the same link.
 * self → rate yourself, comment and sign; ack1/ack2 → read the supervisor's evaluation and sign; else the status.
 */
export default function EvalFlowBox({ token }) {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const [ratings, setRatings] = useState(CRITERIA.map(() => null));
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
      const r = await fetch(`/api/exam/${token}/eval`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ratings, comment, sign }) });
      const j = await r.json();
      if (!r.ok || j.ok === false) throw new Error(j.error || 'ส่งไม่สำเร็จ ลองอีกครั้ง');
      setSent(action === 'self' ? 'ส่งแบบประเมินตนเองแล้ว ระบบส่งต่อให้หัวหน้าประเมินต่อ' : 'เซ็นรับทราบแล้ว ขอบคุณค่ะ');
      setSign(''); await load();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  if (!st) return err ? <div className="ef-box"><p className="ec-err">{err}</p></div> : null;
  if (!st.flow) return null;
  const all = ratings.every(Boolean);

  return (
    <div className="ef-box">
      <div className="ef-head">
        <b>แบบประเมินทดลองงาน ระยะ {st.stage} วัน</b>
        <ol className="ef-steps">{st.steps.map((s) => <li key={s.key} className={s.done ? 'done' : s.key === st.flow ? 'cur' : ''}>{s.label}</li>)}</ol>
      </div>
      {sent && <p className="ef-ok">✓ {sent}</p>}

      {st.flow === 'self' && (
        <>
          <p className="ec-hint">ให้คะแนนตัวเองแต่ละข้อ (5 ดีมาก · 4 ดี · 3 ปานกลาง · 2 ต้องปรับปรุง · 1 ไม่ผ่านเกณฑ์) เขียนความเห็น แล้วเซ็นชื่อ</p>
          <ol className="ef-crit">
            {CRITERIA.map((c, i) => (
              <li key={i}><span>{c}</span>
                <div className="ef-rate" role="radiogroup" aria-label={c}>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <button key={n} type="button" role="radio" aria-checked={ratings[i] === n} aria-label={`${n} ${SCALE[n]}`} className={ratings[i] === n ? 'on' : ''}
                      onClick={() => setRatings((r) => r.map((x, k) => (k === i ? n : x)))}>{n}</button>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <label htmlFor="ef-text" className="ec-label">ความเห็นสำหรับพนักงาน</label>
          <textarea id="ef-text" rows={4} maxLength={1500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="ช่วงที่ผ่านมาได้เรียนรู้อะไร ติดขัดตรงไหน หรืออยากให้ช่วยเรื่องอะไร" />
          <SignaturePad onChange={setSign} label="ลายเซ็นพนักงาน" />
          {err && <p className="ec-err">{err}</p>}
          <button type="button" className="xbtn primary wide" disabled={busy || !all || !sign} onClick={() => send('self')}>
            {busy ? 'กำลังส่ง…' : !all ? `ให้คะแนนอีก ${ratings.filter((x) => !x).length} ข้อ` : !sign ? 'เซ็นชื่อก่อนส่ง' : 'ส่งแบบประเมินตนเอง'}
          </button>
        </>
      )}

      {(st.flow === 'ack1' || st.flow === 'ack2') && st.review && (
        <>
          <p className="ec-hint">{st.review.who}{st.review.by ? ` (${st.review.by})` : ''} ประเมินคุณแล้ว อ่านแล้วกรุณาเซ็นรับทราบ</p>
          {st.review.ratings && (
            <ol className="ef-crit ef-read">
              {CRITERIA.map((c, i) => <li key={i}><span>{c}</span><b>{st.review.ratings[i]} <small>{SCALE[st.review.ratings[i]]}</small></b></li>)}
            </ol>
          )}
          {st.review.result && <p className="ef-res">ผลการประเมิน: <b>{RESULTS[st.review.result]}</b></p>}
          {st.review.comment && <blockquote className="ef-quote">{st.review.comment}</blockquote>}
          <SignaturePad onChange={setSign} label="ลายเซ็นพนักงาน (รับทราบ)" />
          {err && <p className="ec-err">{err}</p>}
          <button type="button" className="xbtn primary wide" disabled={busy || !sign} onClick={() => send('ack')}>{busy ? 'กำลังส่ง…' : sign ? 'เซ็นรับทราบ' : 'เซ็นชื่อก่อนส่ง'}</button>
        </>
      )}

      {!['self', 'ack1', 'ack2'].includes(st.flow) && (
        <p className="ef-wait">{st.flow === 'done' ? 'การประเมินรอบนี้ครบทุกขั้นแล้ว' : `ตอนนี้: ${st.label} ระบบจะแจ้งทาง LINE เมื่อถึงขั้นที่ต้องเซ็นรับทราบ`}</p>
      )}
    </div>
  );
}
