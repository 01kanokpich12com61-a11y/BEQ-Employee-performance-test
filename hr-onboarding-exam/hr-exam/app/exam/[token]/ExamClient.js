'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

export default function ExamClient({ token, info, questions }) {
  const key = `exam-draft-${token}`;
  const [phase, setPhase] = useState(info.startedAt ? 'doing' : 'intro');
  const [answers, setAnswers] = useState({});
  const [startedAt, setStartedAt] = useState(info.startedAt);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [missing, setMissing] = useState([]);
  const [result, setResult] = useState(null);
  const submitted = useRef(false);

  useEffect(() => {
    try { const d = JSON.parse(localStorage.getItem(key) || 'null'); if (d) setAnswers(d); } catch {}
  }, [key]);
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(answers)); } catch {}
  }, [key, answers]);

  const deadline = info.timeLimit && startedAt ? new Date(startedAt).getTime() + info.timeLimit * 60000 : null;
  const left = deadline ? Math.max(0, deadline - now) : null;

  const submit = useCallback(async (auto = false) => {
    if (submitted.current) return;
    if (!auto) {
      const miss = questions.filter((q) => answers[q.id] === undefined || answers[q.id] === '' ).map((q) => q.id);
      if (miss.length) {
        setMissing(miss);
        if (!window.confirm(`ยังไม่ได้ตอบ ${miss.length} ข้อ ต้องการส่งคำตอบเลยหรือไม่?`)) {
          document.getElementById('q-' + miss[0])?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
      } else if (!window.confirm('ยืนยันส่งคำตอบ? ส่งแล้วแก้ไขไม่ได้')) return;
    }
    submitted.current = true;
    setBusy(true); setErr('');
    try {
      const res = await fetch(`/api/exam/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'submit', answers }) });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j.error || 'ส่งคำตอบไม่สำเร็จ');
      try { localStorage.removeItem(key); } catch {}
      setResult(j); setPhase('done'); window.scrollTo(0, 0);
    } catch (e) {
      submitted.current = false;
      setErr(e.message + ' — กรุณาลองกดส่งอีกครั้ง');
    }
    setBusy(false);
  }, [answers, questions, token, key]);

  useEffect(() => {
    if (!deadline || phase !== 'doing') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline, phase]);
  useEffect(() => {
    if (phase === 'doing' && left === 0) submit(true);
  }, [left, phase, submit]);

  const start = async () => {
    setBusy(true);
    try { await fetch(`/api/exam/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start' }) }); } catch {}
    setStartedAt(new Date().toISOString()); setNow(Date.now());
    setPhase('doing'); setBusy(false); window.scrollTo(0, 0);
  };

  const set = (id, v) => { setAnswers((a) => ({ ...a, [id]: v })); setMissing((m) => m.filter((x) => x !== id)); };
  const done = questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '').length;

  if (phase === 'intro') {
    return (
      <div className="exam-wrap">
        <div className="exam-head">
          <div className="sub">แบบทดสอบพนักงาน · อายุงาน {info.milestone} วัน</div>
          <h1>{info.title}</h1>
          <div className="sub">{info.name} ({info.code})</div>
        </div>
        <div className="card">
          {info.description && <p style={{ whiteSpace: 'pre-wrap' }}>{info.description}</p>}
          <ul>
            <li>จำนวน {questions.length} ข้อ: ปรนัย {info.mcCount} ข้อ{info.essayCount > 0 && `, อัตนัย ${info.essayCount} ข้อ`}</li>
            <li>{info.timeLimit ? <>มีเวลาทำ <b>{info.timeLimit} นาที</b> นับจากกดเริ่ม เมื่อหมดเวลาระบบจะส่งคำตอบให้อัตโนมัติ</> : 'ไม่จำกัดเวลา ระบบบันทึกคำตอบไว้ในเครื่องให้ระหว่างทำ'}</li>
            <li>ทำได้ภายใน {info.due} · ส่งได้ครั้งเดียว</li>
            {info.essayCount > 0 && <li>ข้อปรนัยจะตรวจทันที ข้ออัตนัยฝ่าย HR จะตรวจภายหลัง</li>}
          </ul>
          <button className="btn lg" style={{ width: '100%' }} onClick={start} disabled={busy}>{busy ? 'กำลังเริ่ม…' : 'เริ่มทำแบบทดสอบ'}</button>
        </div>
      </div>
    );
  }

  if (phase === 'done') {
    return (
      <div className="center-card">
        <div style={{ fontSize: 46 }}>✅</div>
        <h1>ส่งคำตอบเรียบร้อย</h1>
        {result && (result.needsGrading ? (
          <>
            <div className="muted">คะแนนส่วนปรนัย</div>
            <div className="big-score">{fmt(result.mcScore)} / {fmt(result.mcMax)}</div>
            <p className="muted">ข้ออัตนัยฝ่าย HR จะตรวจและแจ้งผลภายหลัง</p>
          </>
        ) : (
          <>
            <div className="muted">คะแนนของคุณ</div>
            <div className="big-score">{fmt(result.mcScore)} / {fmt(result.max)}</div>
          </>
        ))}
        <p className="muted">ขอบคุณครับ/ค่ะ ปิดหน้านี้ได้เลย</p>
      </div>
    );
  }

  const mm = left !== null ? Math.floor(left / 60000) : 0;
  const ss = left !== null ? Math.floor((left % 60000) / 1000) : 0;

  return (
    <div className="exam-wrap">
      <div className="exam-head">
        <div className="sub">{info.name} ({info.code}) · ทำได้ภายใน {info.due}</div>
        <h1>{info.title}</h1>
      </div>
      {questions.map((q, i) => (
        <div key={q.id} id={'q-' + q.id} className={`exam-q ${missing.includes(q.id) ? 'missing' : ''}`}>
          <div className="qn"><span>ข้อ {i + 1} / {questions.length} · {q.type === 'mc' ? 'เลือกคำตอบที่ถูกที่สุด' : 'เขียนตอบ'}</span><span>{q.points} คะแนน</span></div>
          <div className="qb">{q.body}</div>
          {q.type === 'mc' ? q.choices.map((c, j) => (
            <label key={j} className={`opt ${answers[q.id] === j ? 'on' : ''}`}>
              <input type="radio" name={'q' + q.id} checked={answers[q.id] === j} onChange={() => set(q.id, j)} />
              <span><b>{TH[j]}.</b> {c}</span>
            </label>
          )) : (
            <textarea rows={6} value={answers[q.id] || ''} onChange={(e) => set(q.id, e.target.value)} placeholder="พิมพ์คำตอบของคุณ" />
          )}
        </div>
      ))}
      {err && <div className="alert bad">{err}</div>}
      <button className="btn lg" style={{ width: '100%', marginTop: 8 }} disabled={busy} onClick={() => submit(false)}>{busy ? 'กำลังส่ง…' : 'ส่งคำตอบ'}</button>
      <div className="sticky-bar">
        <div className="in">
          <span className="small nowrap">ตอบแล้ว {done}/{questions.length}</span>
          <div className="progress"><div style={{ width: `${(done / Math.max(1, questions.length)) * 100}%` }} /></div>
          {left !== null && <span className={`timer ${left < 60000 ? 'low' : ''}`}>⏱ {mm}:{String(ss).padStart(2, '0')}</span>}
        </div>
      </div>
    </div>
  );
}

function fmt(n) { const v = Number(n); return Number.isInteger(v) ? v : v.toFixed(1); }
