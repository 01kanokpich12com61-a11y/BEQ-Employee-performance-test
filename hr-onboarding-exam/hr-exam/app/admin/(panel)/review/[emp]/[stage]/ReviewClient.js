'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/components/ui';
import SignaturePad from '@/components/SignaturePad';
import { CRITERIA, ATTEND, totalPercent } from '@/lib/evaluation';
import { withTitle } from '@/lib/util';

const RESULTS = { pass: 'ผ่าน', continue: 'ทดลองงานต่อ', fail: 'ไม่ผ่าน' };
const choices = (stage) => (stage >= 60 ? ['pass', 'fail', 'continue'] : ['fail', 'continue']);
const when = (iso) => (iso ? new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' }) : '');

export default function ReviewClient({ nextWho = 'COO', emp, stage, flow, flowLabel, steps, parts, mayAct, rates = true, canSkip, manager, exam, attend, adminComment, suggested, doneMine }) {
  const router = useRouter();
  const [ratings, setRatings] = useState(CRITERIA.map(() => null));
  const [result, setResult] = useState(flow === 'coo' ? suggested : null);
  const [comment, setComment] = useState(flow === 'hr' ? adminComment : '');
  const [att, setAtt] = useState(attend);
  const [sign, setSign] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const supStep = flow === 'sup1' || flow === 'sup2';
  const pct = totalPercent(ratings);
  const ready = sign && (flow === 'hr' || (flow === 'coo' ? !!result : flow === 'ceo' ? !!comment.trim() : rates ? ratings.every(Boolean) && result && comment.trim() : comment.trim()));

  async function go(action) {
    if (action === 'skip' && !confirm(`ข้ามขั้น "${flowLabel}" ไปขั้นถัดไป? (ขั้นนี้จะไม่มีลายเซ็น)`)) return;
    setBusy(true); setMsg(null);
    const r = await api(`/api/admin/review/${emp.id}/${stage}`, 'POST', { action, step: flow, ratings, result, comment, sign, ...att });
    setBusy(false);
    if (r.ok) { setMsg({ ok: true, t: action === 'skip' ? 'ข้ามขั้นแล้ว' : r.waiting ? `ส่งแล้ว รอหัวหน้าในชั้นเดียวกันอีก ${r.waiting} คน ระบบจึงส่งต่อขั้นถัดไป` : 'ส่งแล้ว ระบบส่งต่อขั้นถัดไปให้' }); router.refresh(); }
    else setMsg({ ok: false, t: r.error || 'ส่งไม่สำเร็จ' });
  }

  return (
    <>
      <div className="topbar">
        <Link href="/admin/review" className="btn ghost sm">← ประเมินพนักงาน</Link>
        <h1>ประเมินระยะ {stage} วัน</h1>
        <div className="spacer" />
        {manager && <a className="btn ghost" href={`/admin/print/eval/${emp.id}?stage=${stage}`} target="_blank" rel="noreferrer">พิมพ์แบบประเมิน</a>}
      </div>

      <div className="card ev-head">
        <div><span className="muted small">ชื่อ-นามสกุล</span><b>{withTitle(emp)}{emp.nickname ? ` (${emp.nickname})` : ''}</b></div>
        <div><span className="muted small">ตำแหน่ง / ฝ่าย</span><b>{emp.position || '-'}</b><span className="muted small">{emp.department || '-'}</span></div>
        <div><span className="muted small">วันเริ่มงาน</span><b>{emp.start}</b></div>
        <div><span className="muted small">แบบทดสอบ</span><b>{!exam ? 'ยังไม่ได้ส่ง' : exam.status === 'graded' ? `ได้ ${exam.score}` : exam.status === 'submitted' ? 'ส่งแล้ว รอตรวจข้อเขียน' : 'ยังไม่ได้ทำ'}</b></div>
      </div>

      <div className="card">
        <ol className="rv-steps">{steps.map((s) => <li key={s.key} className={s.done ? 'done' : s.key === flow ? 'cur' : ''}>{s.label}</li>)}</ol>
        <p className="small" style={{ margin: '10px 0 0' }}>ตอนนี้: <b>{flowLabel}</b></p>
        {canSkip && !mayAct && <button className="btn ghost sm" style={{ marginTop: 10 }} disabled={busy} onClick={() => go('skip')}>ข้ามขั้นนี้ (กรณีผู้รับผิดชอบไม่อยู่)</button>}
      </div>

      {msg && <div className={`alert ${msg.ok ? 'ok' : 'bad'}`}>{msg.t}</div>}
      {doneMine && !msg && <div className="alert ok">คุณประเมินขั้นนี้แล้ว รอหัวหน้าคนอื่นในชั้นเดียวกัน</div>}

      {parts.map((p) => (
        <div className="card rv-part" key={p.who}>
          <h2>{p.who}</h2>
          {p.ratings && (
            <ol className="rv-read">{CRITERIA.map((c, i) => <li key={i}><span>{c}</span><b>{p.ratings[i]}</b></li>)}
              <li className="rv-sum"><span>คะแนนรวม</span><b>{totalPercent(p.ratings)}%</b></li></ol>
          )}
          {p.result && <p className="small">ผลการประเมิน: <b>{RESULTS[p.result]}</b></p>}
          {p.comment ? <blockquote className="ef-quote">{p.comment}</blockquote> : <p className="muted small">ไม่มีความเห็น</p>}
          <div className="rv-signs">
            {p.sign?.img && <figure><img src={p.sign.img} alt={`ลายเซ็น ${p.sign.name}`} /><figcaption>{p.sign.name} · {when(p.sign.at)}</figcaption></figure>}
            {p.ack?.img && <figure><img src={p.ack.img} alt="ลายเซ็นพนักงานรับทราบ" /><figcaption>พนักงานรับทราบ · {when(p.ack.at)}</figcaption></figure>}
          </div>
        </div>
      ))}

      {mayAct && (
        <div className="card">
          <h2>{supStep ? `ส่วนของ${flow === 'sup1' ? 'หัวหน้าชั้นต้น' : 'หัวหน้าชั้นสูงสุด'}` : flow === 'coo' ? 'ผลการพิจารณาของ COO' : flow === 'ceo' ? 'ความเห็นของ CEO' : 'HR ตรวจทาน'}</h2>
          {flow === 'ceo' && <p className="small muted" style={{ marginTop: -6 }}>อ่านส่วนของทุกคนด้านบน แล้วเขียนความเห็นและเซ็น เพื่อส่งให้ COO พิจารณาผล</p>}
          {flow === 'hr' && <p className="small muted" style={{ marginTop: -6 }}>ตรวจทานส่วนของทุกคนด้านบน แล้วเซ็นเพื่อส่งให้ {nextWho} {nextWho === 'CEO' ? 'ให้ความเห็น' : 'พิจารณา'} · วันขาด/ลาและความเห็นใส่หรือไม่ก็ได้</p>}
          {flow === 'coo' && (
            <>
              <p className="small muted" style={{ marginTop: -6 }}>เลือกผลการประเมินระยะ {stage} วัน แล้วเซ็นเพื่อจบการประเมิน{suggested ? ` (หัวหน้าเสนอ: ${RESULTS[suggested]})` : ''}</p>
              <div className="row" style={{ gap: 16 }}>
                {choices(stage).map((r) => <label key={r} className="row" style={{ fontSize: 15 }}><input type="radio" name="coo-result" checked={result === r} onChange={() => setResult(r)} /> <b>{RESULTS[r]}</b></label>)}
              </div>
            </>
          )}
          {supStep && !rates && <p className="small muted" style={{ marginTop: -6 }}>อ่านความเห็นของพนักงาน แล้วเขียนความเห็นของคุณและเซ็น · หัวหน้าชั้นสูงสุดเป็นผู้ให้คะแนนข้อ 1–10</p>}
          {supStep && rates && (
            <>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <p className="small muted" style={{ margin: 0 }}>5 ดีมาก · 4 ดี · 3 ปานกลาง · 2 ต้องปรับปรุง (ผ่านเกณฑ์) · 1 ไม่ผ่านเกณฑ์</p>
                {pct !== null && <span className="ev-total">คะแนนรวม <b>{pct}%</b></span>}
              </div>
              <ol className="ev-crit">
                {CRITERIA.map((c, i) => (
                  <li key={i}><span>{c}{parts.length > 0 && <small className="rv-prev"> {parts.filter((p) => p.ratings).map((p) => `${p.who.replace('ความเห็นของพนักงาน', 'พนักงาน')} ${p.ratings[i]}`).join(' · ')}</small>}</span>
                    <div className="ev-rate" role="radiogroup" aria-label={c}>
                      {[5, 4, 3, 2, 1].map((n) => <button key={n} type="button" role="radio" aria-checked={ratings[i] === n} className={ratings[i] === n ? 'on' : ''} onClick={() => setRatings((r) => r.map((x, k) => (k === i ? n : x)))}>{n}</button>)}
                    </div>
                  </li>
                ))}
              </ol>
              <div className="row" style={{ marginTop: 12 }}>
                <span className="small"><b>สรุปผลการประเมิน</b></span>
                {choices(stage).map((r) => <label key={r} className="row small"><input type="radio" name="result" checked={result === r} onChange={() => setResult(r)} /> {RESULTS[r]}</label>)}
              </div>
            </>
          )}
          {flow === 'hr' && (
            <div className="ev-att">
              {ATTEND.map(([k, label]) => (
                <label key={k} className="f"><span>{label}</span>
                  <input type="number" inputMode="decimal" min="0" step={k === 'warnings' ? 1 : 0.5} value={att[k]} onChange={(e) => setAtt((a) => ({ ...a, [k]: e.target.value }))} /></label>
              ))}
            </div>
          )}
          <label className="f" style={{ marginTop: 12 }}><span>{supStep ? `ความเห็นของคุณ (หัวหน้าชั้น${flow === 'sup1' ? 'ต้น' : 'สูงสุด'}) · ต้องกรอก` : flow === 'coo' ? 'หมายเหตุ (ไม่ใส่ก็ได้)' : flow === 'ceo' ? 'ความเห็นของ CEO · ต้องกรอก' : 'ความเห็นสำหรับฝ่ายบริหารสำนักงาน (ไม่ใส่ก็ได้)'}</span>
            <textarea rows={4} maxLength={1500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={supStep || flow === 'ceo' ? 'จุดเด่น สิ่งที่ควรพัฒนา และข้อเสนอแนะต่อพนักงาน' : undefined} /></label>
          <div style={{ maxWidth: 520, marginTop: 12 }}><SignaturePad onChange={setSign} label="ลายเซ็นของคุณ" /></div>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn" disabled={busy || !ready} onClick={() => go('submit')}>
              {busy ? 'กำลังส่ง…' : !sign ? 'เซ็นชื่อก่อนส่ง' : supStep && rates && !ratings.every(Boolean) ? `ให้คะแนนอีก ${ratings.filter((x) => !x).length} ข้อ` : ((supStep && rates) || flow === 'coo') && !result ? 'เลือกผลการประเมิน' : (supStep || flow === 'ceo') && !comment.trim() ? 'เขียนความเห็นก่อนส่ง' : flow === 'hr' ? `เซ็นและส่งให้ ${nextWho}` : flow === 'ceo' ? 'เซ็นและส่งให้ COO' : flow === 'coo' ? 'ยืนยันผลและเซ็น (ส่งให้พนักงานเซ็นรับทราบ)' : 'ส่งผลประเมิน'}
            </button>
            {canSkip && <button className="btn ghost" disabled={busy} onClick={() => go('skip')}>ข้ามขั้นนี้</button>}
          </div>
        </div>
      )}
    </>
  );
}
