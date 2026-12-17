'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

export default function ExamClient({ token, info, questions }) {
  const key = `exam-draft-${token}`;
  const [phase, setPhase] = useState(info.startedAt ? 'doing' : 'intro');
  const [answers, setAnswers] = useState({});
  const [idx, setIdx] = useState(0);
  const [startedAt, setStartedAt] = useState(info.startedAt);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [review, setReview] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [result, setResult] = useState(null);
  const submitted = useRef(false);
  const total = questions.length;
  const q = questions[idx];

  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(key) || 'null');
      if (d?.answers) { setAnswers(d.answers); if (Number.isInteger(d.idx)) setIdx(Math.min(d.idx, total - 1)); }
    } catch {}
  }, [key, total]);
  useEffect(() => {
    if (phase !== 'doing') return;
    try { localStorage.setItem(key, JSON.stringify({ answers, idx })); setSaved(true); } catch {}
    const t = setTimeout(() => setSaved(false), 1200);
    return () => clearTimeout(t);
  }, [key, answers, idx, phase]);

  const isAnswered = useCallback((qq) => answers[qq.id] !== undefined && String(answers[qq.id]).trim() !== '', [answers]);
  const doneCount = useMemo(() => questions.filter(isAnswered).length, [questions, isAnswered]);
  const missing = useMemo(() => questions.map((qq, i) => (isAnswered(qq) ? null : i)).filter((x) => x !== null), [questions, isAnswered]);

  const deadline = info.timeLimit && startedAt ? new Date(startedAt).getTime() + info.timeLimit * 60000 : null;
  const left = deadline ? Math.max(0, deadline - now) : null;

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    setBusy(true); setErr('');
    try {
      const res = await fetch(`/api/exam/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'submit', answers }) });
      const j = await res.json();
      if (!res.ok || !j.ok) throw new Error(j.error || 'ส่งคำตอบไม่สำเร็จ');
      try { localStorage.removeItem(key); } catch {}
      setResult(j); setReview(false); setPhase('done'); window.scrollTo(0, 0);
    } catch (e) {
      submitted.current = false;
      setErr(e.message + ' — กรุณาตรวจสอบอินเทอร์เน็ตแล้วกดส่งอีกครั้ง');
    }
    setBusy(false);
  }, [answers, token, key]);

  useEffect(() => {
    if (!deadline || phase !== 'doing') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline, phase]);
  useEffect(() => { if (phase === 'doing' && left === 0) submit(); }, [left, phase, submit]);

  const go = useCallback((i) => { setIdx(Math.max(0, Math.min(total - 1, i))); setNavOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }, [total]);
  const choose = useCallback((id, v) => setAnswers((a) => ({ ...a, [id]: v })), []);

  // Keyboard shortcuts on desktop: 1-6 choose, arrows move, Enter = next
  useEffect(() => {
    if (phase !== 'doing' || review) return;
    const onKey = (e) => {
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (q?.type === 'mc' && /^[1-6]$/.test(e.key)) {
        const n = Number(e.key) - 1;
        if (n < q.choices.length) { choose(q.id, n); e.preventDefault(); }
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') { idx < total - 1 ? go(idx + 1) : setReview(true); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { go(idx - 1); e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, review, q, idx, total, go, choose]);

  const start = async () => {
    setBusy(true);
    try { await fetch(`/api/exam/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start' }) }); } catch {}
    setStartedAt(new Date().toISOString()); setNow(Date.now());
    setPhase('doing'); setBusy(false); window.scrollTo(0, 0);
  };

  /* ---------------- intro ---------------- */
  if (phase === 'intro') {
    return (
      <div className="ex-page">
        <div className="ex-intro">
          <div className="ex-brand">{info.company || 'ฝ่ายบุคคล'}</div>
          <div className="ex-badge">อายุงาน {info.milestone} วัน</div>
          <h1 className="ex-title">{info.title}</h1>
          <p className="ex-hello">สวัสดีคุณ<b>{info.name}</b> <span className="muted">({info.code})</span></p>
          {info.description && <p className="ex-desc">{info.description}</p>}
          <div className="ex-facts">
            <div><span className="ex-ico">📝</span><b>{total} ข้อ</b><small>ปรนัย {info.mcCount}{info.essayCount > 0 && ` · อัตนัย ${info.essayCount}`}</small></div>
            <div><span className="ex-ico">⏱</span><b>{info.timeLimit ? `${info.timeLimit} นาที` : 'ไม่จำกัดเวลา'}</b><small>{info.timeLimit ? 'นับจากกดเริ่ม' : 'ทำตามสะดวก'}</small></div>
            <div><span className="ex-ico">📅</span><b>{info.due}</b><small>ทำให้เสร็จภายใน</small></div>
          </div>
          <ul className="ex-rules">
            <li>ระบบบันทึกคำตอบในเครื่องให้อัตโนมัติ ปิดแล้วกลับมาทำต่อได้</li>
            <li>ส่งคำตอบได้ครั้งเดียว ก่อนส่งจะมีหน้าให้ตรวจทาน</li>
            {info.essayCount > 0 && <li>ข้อปรนัยตรวจทันที ข้ออัตนัยฝ่าย HR จะตรวจภายหลัง</li>}
          </ul>
          <button className="btn lg block" onClick={start} disabled={busy}>{busy ? 'กำลังเริ่ม…' : 'เริ่มทำแบบทดสอบ →'}</button>
        </div>
      </div>
    );
  }

  /* ---------------- done ---------------- */
  if (phase === 'done') {
    const got = Number(result?.mcScore || 0);
    const max = Number(result?.needsGrading ? result?.mcMax : result?.max) || 0;
    const pct = max ? Math.round((got / max) * 100) : 0;
    return (
      <div className="ex-page">
        <div className="ex-intro center">
          <div className="ring" style={{ '--p': pct }}><div><b>{fmt(got)}</b><span>/ {fmt(max)}</span></div></div>
          <h1 className="ex-title" style={{ marginTop: 18 }}>ส่งคำตอบเรียบร้อย 🎉</h1>
          <p className="muted">{result?.needsGrading ? 'นี่คือคะแนนส่วนปรนัย ข้ออัตนัยฝ่าย HR จะตรวจและแจ้งผลภายหลัง' : 'ขอบคุณที่ทำแบบทดสอบ'}</p>
          <p className="muted small">ปิดหน้านี้ได้เลย</p>
        </div>
      </div>
    );
  }

  /* ---------------- doing ---------------- */
  const mm = left !== null ? Math.floor(left / 60000) : 0;
  const ss = left !== null ? Math.floor((left % 60000) / 1000) : 0;
  const last = idx === total - 1;

  const Navigator = (
    <div className="qnav">
      <div className="qnav-head"><b>ข้อสอบทั้งหมด</b><span className="muted small">ตอบแล้ว {doneCount}/{total}</span>{navOpen && <button type="button" className="btn ghost sm" onClick={() => setNavOpen(false)} aria-label="ปิด">✕</button>}</div>
      <div className="qnav-grid">
        {questions.map((qq, i) => (
          <button key={qq.id} type="button" onClick={() => go(i)}
            className={`qn-btn ${isAnswered(qq) ? 'done' : ''} ${i === idx ? 'cur' : ''} ${qq.type === 'essay' ? 'essay' : ''}`}
            aria-label={`ข้อ ${i + 1}${isAnswered(qq) ? ' ตอบแล้ว' : ''}`}>{i + 1}</button>
        ))}
      </div>
      <div className="qnav-legend small muted"><span className="dot done" /> ตอบแล้ว <span className="dot" /> ยังไม่ตอบ <span className="dot essay" /> อัตนัย</div>
      <button type="button" className="btn block" style={{ marginTop: 12 }} onClick={() => { setNavOpen(false); setReview(true); }}>ตรวจทานและส่งคำตอบ</button>
      <div className="kbd-hint small muted">คีย์ลัด: <kbd>1</kbd>–<kbd>4</kbd> เลือกคำตอบ · <kbd>←</kbd><kbd>→</kbd> เปลี่ยนข้อ</div>
    </div>
  );

  return (
    <div className="ex-doing">
      <header className="ex-top">
        <div className="ex-top-in">
          <div className="ex-top-title">
            <span className="ex-top-name">{info.title}</span>
            <span className="ex-top-sub">{info.name}</span>
          </div>
          {left !== null && <span className={`chip-timer ${left < 60000 ? 'low' : ''}`}>⏱ {mm}:{String(ss).padStart(2, '0')}</span>}
          <span className={`save-dot ${saved ? 'on' : ''}`} title="บันทึกอัตโนมัติ">✓ บันทึกแล้ว</span>
          <button type="button" className="btn ghost sm nav-toggle" onClick={() => setNavOpen(true)}>☰ {doneCount}/{total}</button>
        </div>
        <div className="ex-progress"><div style={{ width: `${(doneCount / total) * 100}%` }} /></div>
      </header>

      <div className="ex-layout">
        <main className="ex-main">
          <div className="ex-card" key={q.id}>
            <div className="ex-qmeta">
              <span className="ex-qnum">ข้อ {idx + 1}<span className="muted"> / {total}</span></span>
              <span className={`pill ${q.type === 'mc' ? 'sent' : 'submitted'}`}>{q.type === 'mc' ? 'ปรนัย' : 'อัตนัย'} · {q.points} คะแนน</span>
            </div>
            <div className="ex-qbody">{q.body}</div>
            {q.type === 'mc' ? (
              <div className="ex-choices" role="radiogroup">
                {q.choices.map((c, j) => {
                  const on = answers[q.id] === j;
                  return (
                    <button key={j} type="button" role="radio" aria-checked={on} className={`ex-choice ${on ? 'on' : ''}`} onClick={() => choose(q.id, j)}>
                      <span className="ex-letter">{on ? '✓' : TH[j]}</span>
                      <span className="ex-ctext">{c}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <textarea className="ex-essay" rows={8} value={answers[q.id] || ''} onChange={(e) => choose(q.id, e.target.value)} placeholder="พิมพ์คำตอบของคุณที่นี่…" />
                <div className="small muted right">{(answers[q.id] || '').length} ตัวอักษร</div>
              </>
            )}
          </div>
        </main>
        <aside className="ex-side">{Navigator}</aside>
      </div>

      <footer className="ex-bottom">
        <div className="ex-bottom-in">
          <button type="button" className="btn ghost" onClick={() => go(idx - 1)} disabled={idx === 0}>← ก่อนหน้า</button>
          <span className="ex-step muted small">{idx + 1} / {total}</span>
          {last
            ? <button type="button" className="btn" onClick={() => setReview(true)}>ตรวจทานและส่ง</button>
            : <button type="button" className="btn" onClick={() => go(idx + 1)}>ถัดไป →</button>}
        </div>
      </footer>

      {navOpen && (
        <div className="sheet-bg" onMouseDown={(e) => e.target === e.currentTarget && setNavOpen(false)}>
          <div className="sheet">{Navigator}</div>
        </div>
      )}

      {review && (
        <div className="sheet-bg" onMouseDown={(e) => e.target === e.currentTarget && !busy && setReview(false)}>
          <div className="sheet">
            <h2 style={{ marginBottom: 6 }}>ตรวจทานก่อนส่ง</h2>
            <p className="muted" style={{ marginTop: 0 }}>ตอบแล้ว <b style={{ color: 'var(--ink)' }}>{doneCount}</b> จาก {total} ข้อ</p>
            {missing.length > 0 ? (
              <div className="alert warn">
                ยังไม่ได้ตอบ {missing.length} ข้อ:
                <div className="row" style={{ marginTop: 8, gap: 6 }}>
                  {missing.map((i) => <button key={i} type="button" className="qn-btn" onClick={() => { setReview(false); go(i); }}>{i + 1}</button>)}
                </div>
              </div>
            ) : <div className="alert ok">ตอบครบทุกข้อแล้ว 👍</div>}
            <p className="small muted">เมื่อส่งแล้วจะแก้ไขคำตอบไม่ได้</p>
            {err && <div className="alert bad">{err}</div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn ghost" onClick={() => setReview(false)} disabled={busy}>กลับไปแก้ไข</button>
              <button type="button" className="btn" onClick={submit} disabled={busy}>{busy ? 'กำลังส่ง…' : missing.length ? 'ส่งเลย' : 'ยืนยันส่งคำตอบ'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function fmt(n) { const v = Number(n); return Number.isInteger(v) ? v : v.toFixed(1); }
