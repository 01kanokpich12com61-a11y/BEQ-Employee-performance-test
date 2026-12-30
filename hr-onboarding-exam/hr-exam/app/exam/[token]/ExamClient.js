'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MatchQ, SelectQ, DrawQ, Item } from '@/components/QTypes';
import StopChips from '@/components/StopChips';
import Brand from '@/components/Brand';
import EvalFlowBox from '@/components/EvalFlowBox';
import { stageLabel, stageName, isPeriodic } from '@/lib/stage';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

function splitTitle(t) {
  const i = t.indexOf(':');
  return i > 0 ? [t.slice(0, i).trim(), t.slice(i + 1).trim()] : ['', t];
}

const TYPE_HINT = { mc: 'เลือกคำตอบที่ถูกที่สุด', essay: 'เขียนตอบ', match: 'จับคู่โยงเส้น', select: 'ขีดเส้นใต้คำที่ถูกต้อง', draw: 'วาด / วงบนภาพ' };

export default function ExamClient({ token, info, questions, journey }) {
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
  const [result, setResult] = useState(null);
  const submitted = useRef(false);
  const total = questions.length;
  const q = questions[idx];
  const [kicker, subject] = splitTitle(info.title);
  const firstName = info.name.replace(/^\[TEST\]\s*/, '').split(/\s+/)[0];

  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(key) || 'null');
      if (d?.answers) { setAnswers(d.answers); if (Number.isInteger(d.idx)) setIdx(Math.min(d.idx, total - 1)); }
    } catch {}
  }, [key, total]);
  useEffect(() => {
    if (phase !== 'doing') return;
    try { localStorage.setItem(key, JSON.stringify({ answers, idx })); } catch {}
  }, [key, answers, idx, phase]);

  const isAnswered = useCallback((qq) => {
    const v = answers[qq.id];
    if (v === undefined || v === null) return false;
    if (qq.type === 'match') return Object.keys(v).length >= (qq.left?.length || 1);
    if (qq.type === 'select') return Array.isArray(v) && v.length > 0;
    return String(v).trim() !== '';
  }, [answers]);
  const doneCount = useMemo(() => questions.filter(isAnswered).length, [questions, isAnswered]);
  const missing = useMemo(() => questions.map((qq, i) => (isAnswered(qq) ? null : i)).filter((x) => x !== null), [questions, isAnswered]);

  // ---- anti-cheating: leaving the page blurs the exam and is recorded for HR ----
  const [away, setAway] = useState(false);
  const [zoom, setZoom] = useState(null); // image shown full screen
  const awaySince = useRef(0);
  const beacon = useCallback((data) => {
    const payload = JSON.stringify({ action: 'away', ...data });
    try { if (navigator.sendBeacon && navigator.sendBeacon(`/api/exam/${token}`, new Blob([payload], { type: 'application/json' }))) return; } catch {}
    fetch(`/api/exam/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  }, [token]);
  useEffect(() => {
    if (phase !== 'doing') return;
    // Phones (and the LINE in-app browser) send "blur" while scrolling or tapping, so there only a hidden page counts
    // (switching app, going home, locking the screen). On a computer, losing focus for more than 1.5 s counts too.
    const touch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    let timer = 0;
    const leave = () => {
      if (awaySince.current) return;
      awaySince.current = Date.now(); setAway(true); beacon({ left: 1 });
    };
    const back = () => {
      if (!awaySince.current || document.hidden || (!touch && !document.hasFocus())) return;
      const ms = Date.now() - awaySince.current; awaySince.current = 0;
      if (ms > 300) beacon({ ms });
    };
    const onVis = () => { if (document.hidden) leave(); else back(); };
    const onBlur = () => { clearTimeout(timer); timer = setTimeout(() => { if (!document.hasFocus()) leave(); }, 1500); };
    const onFocus = () => { clearTimeout(timer); back(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', leave);
    if (!touch) { window.addEventListener('blur', onBlur); window.addEventListener('focus', onFocus); }
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [phase, beacon]);
  // no copying, selecting or right-click menus on the questions; answer boxes still work normally
  useEffect(() => {
    if (phase !== 'doing') return;
    const field = (t) => t && t.closest && t.closest('textarea, input, [contenteditable="true"]');
    const stop = (e) => { if (!field(e.target)) e.preventDefault(); };
    const keys = (e) => {
      if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'a', 'p', 's', 'u'].includes(String(e.key).toLowerCase()) && !field(e.target)) e.preventDefault();
    };
    ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart'].forEach((ev) => document.addEventListener(ev, stop));
    document.addEventListener('keydown', keys);
    return () => {
      ['copy', 'cut', 'contextmenu', 'selectstart', 'dragstart'].forEach((ev) => document.removeEventListener(ev, stop));
      document.removeEventListener('keydown', keys);
    };
  }, [phase]);
  // watermark: name · code · date and time (updated every minute) repeated across the page
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { if (phase !== 'doing') return; const t = setInterval(() => setClock(Date.now()), 30000); return () => clearInterval(t); }, [phase]);
  const mark = useMemo(() => {
    const d = new Date(clock);
    const when = d.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
    const txt = `${info.name.replace(/^\[TEST\]\s*/, '')} · ${info.code || ''} · ${when}`.replace(/[&<>"]/g, '');
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='460' height='230'><text x='230' y='120' text-anchor='middle' transform='rotate(-22 230 115)' font-family='Anuphan, sans-serif' font-size='15' font-weight='600' fill='rgba(16,57,42,0.12)'>${txt}</text></svg>`;
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }, [clock, info.name, info.code]);

  // the earlier of: the time limit, and the moment HR closes the exam window
  const limitEnd = info.timeLimit && startedAt ? new Date(startedAt).getTime() + info.timeLimit * 60000 : null;
  const closeEnd = info.closesAt ? new Date(info.closesAt).getTime() : null;
  const deadline = limitEnd && closeEnd ? Math.min(limitEnd, closeEnd) : (limitEnd || (startedAt ? closeEnd : null));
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
      setErr(`${e.message} ตรวจสอบอินเทอร์เน็ตแล้วกดส่งอีกครั้ง คำตอบของคุณยังอยู่ครบ`);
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

  useEffect(() => {
    if (phase !== 'doing' || review || navOpen || zoom) return;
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
  }, [phase, review, navOpen, zoom, q, idx, total, go, choose]);

  const start = async () => {
    setBusy(true);
    try { await fetch(`/api/exam/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start' }) }); } catch {}
    setStartedAt(new Date().toISOString()); setNow(Date.now());
    setPhase('doing'); setBusy(false); window.scrollTo(0, 0);
  };

  /* ---------------- intro ---------------- */
  if (phase === 'intro' || phase === 'done') {
    const done = phase === 'done';
    return (
      <div className={`hp ${done ? 'hp-done' : ''}`}>
        <header className="hp-nav">
          <div className="hp-wrap hp-nav-in"><Brand company={info.company} light /></div>
        </header>
        <main className="hp-wrap hp-grid">
          <section className="hp-intro">
            {done ? (
              <>
                <p className="hp-eyebrow">ส่งคำตอบเรียบร้อย</p>
                <h1 className="hp-h1">ส่งแบบทดสอบ<br />{info.milestone === 1 ? 'วันแรก' : stageName(info.milestone)}แล้ว</h1>
                <p className="hp-lead">ขอบคุณคุณ{firstName} {info.grader || 'ฝ่าย HR'} จะตรวจและแจ้งผล ด่านต่อไประบบจะส่งให้ทาง LINE</p>
              </>
            ) : (
              <>
                <p className="hp-eyebrow">สวัสดี คุณ{firstName}</p>
                {info.milestone === 1
                  ? <h1 className="hp-big"><span className="hp-unit">แบบทดสอบ<br />วันแรกของคุณ</span></h1>
                  : info.milestone >= 360
                    ? <h1 className="hp-big"><span className="hp-unit">{info.milestone >= 100000 ? 'แบบทดสอบ' : 'รอบประเมิน'}<br />{info.label}</span></h1>
                    : <h1 className="hp-big"><span className="hp-num">{info.milestone}</span><span className="hp-unit">{info.unit}<br />แบบทดสอบด่านนี้</span></h1>}
                <p className="hp-lead">{info.milestone === 1 ? 'ทบทวนสิ่งที่ได้จากการปฐมนิเทศวันนี้' : info.reportOn ? (info.reportTomorrow ? `พรุ่งนี้ (${info.reportOn}) คุณจะครบ ${info.label}` : `คุณจะครบ ${info.label} วันที่ ${info.reportOn}`) : stageName(info.milestone)} ทำแบบทดสอบให้เสร็จ{info.dueToday ? 'ภายในวันนี้' : `ภายใน ${info.due}`} ใช้เวลาไม่นาน ตอบตามที่เข้าใจได้เลย</p>
              </>
            )}
            <StopChips stops={journey.stops} today={journey.today} stamp={done} />
          </section>

          <section className="hp-card">
            {done ? (
              <div className="center">
                <div className="xd-check" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                </div>
                <p className="hp-h2" style={{ margin: '14px 0 6px' }}>ได้รับคำตอบแล้ว</p>
                <p className="hp-muted">{info.grader || 'ฝ่าย HR'} จะตรวจและแจ้งผลให้ทราบภายหลัง</p>
                {info.evalStage && <EvalFlowBox token={token} />}
                <a className="xbtn ghost wide" href="/" style={{ marginTop: 18 }}>กลับหน้าแรก</a>
              </div>
            ) : (
              <>
                {kicker && <p className="hp-label">{kicker}</p>}
                <h2 className="hp-h2">{subject}</h2>
                {info.description && <p className="hp-muted">{info.description}</p>}
                <dl className="xi-facts">
                  <div><dt>จำนวนข้อ</dt><dd>{total} ข้อ<small>ระบบตรวจ {info.mcCount}{info.essayCount > 0 && `, ${info.grader || 'HR'} ตรวจ ${info.essayCount}`}</small></dd></div>
                  <div><dt>เวลา</dt><dd>{info.timeLimit ? `${info.timeLimit} นาที` : 'ไม่จำกัด'}<small>{info.timeLimit ? 'เริ่มนับเมื่อกดเริ่ม' : 'ทำได้ตามสะดวก'}</small></dd></div>
                  <div><dt>ส่งภายใน</dt><dd className={info.overdue ? 'late' : ''}>{info.dueToday ? `วันนี้ ${info.due}` : info.due}{info.overdue && <small>เลยกำหนดแล้ว ยังส่งได้แต่จะบันทึกว่าส่งช้า</small>}</dd></div>
                </dl>
                <ul className="xi-notes">
                  <li>คำตอบถูกบันทึกในเครื่องตลอด ปิดหน้าแล้วกลับมาทำต่อได้</li>
                  <li>ก่อนส่งจะมีหน้าให้ตรวจทาน ส่งแล้วแก้ไขไม่ได้</li>
                  <li>ระหว่างทำ อย่าสลับไปแอปหรือหน้าอื่น ข้อสอบจะถูกซ่อน และระบบจะบันทึกให้ HR ทราบ</li>
                  {info.essayCount > 0 && <li>ระบบตรวจข้อเลือกตอบให้อัตโนมัติ ส่วนข้อเขียน {info.grader || 'ฝ่าย HR'} จะตรวจให้</li>}
                </ul>
                <div className="xi-cta">
                  <button className="xbtn primary wide" onClick={start} disabled={busy}>{busy ? 'กำลังเปิดแบบทดสอบ…' : 'เริ่มทำแบบทดสอบ'}</button>
                </div>
              </>
            )}
          </section>
        </main>
      </div>
    );
  }

  /* ---------------- doing ---------------- */
  const mm = left !== null ? Math.floor(left / 60000) : 0;
  const ss = left !== null ? Math.floor((left % 60000) / 1000) : 0;
  const last = idx === total - 1;

  const Grid = (
    <div className="xg">
      <div className="xg-head">
        <b>ไปยังข้อ</b>
        <span>ตอบแล้ว {doneCount} จาก {total}</span>
      </div>
      <div className="xg-grid">
        {questions.map((qq, i) => (
          <button key={qq.id} type="button" onClick={() => go(i)}
            className={`xg-n ${isAnswered(qq) ? 'done' : ''} ${i === idx ? 'cur' : ''} ${qq.type === 'essay' || qq.type === 'draw' ? 'essay' : ''}`}
            aria-label={`ข้อ ${i + 1}${isAnswered(qq) ? ' ตอบแล้ว' : ' ยังไม่ตอบ'}`}>{i + 1}</button>
        ))}
      </div>
      <p className="xg-legend"><i className="done" />ตอบแล้ว <i />ยังไม่ตอบ <i className="essay" />เขียนตอบ</p>
      <button type="button" className="xbtn primary wide" onClick={() => { setNavOpen(false); setReview(true); }}>ตรวจทานและส่ง</button>
      <p className="xg-keys">ใช้แป้น 1–4 เลือกคำตอบ และ ← → เปลี่ยนข้อ</p>
    </div>
  );

  return (
    <div className={`xq xq-guard ${away ? 'is-away' : ''} ${zoom ? 'zooming' : ''}`}>
      <div className="xq-mark" aria-hidden style={{ backgroundImage: mark }} />
      {zoom && <ZoomView src={zoom} onClose={() => setZoom(null)} />}
      {away && (
        <div className="xq-away" role="dialog" aria-modal="true">
          <div className="xq-away-box">
            <div className="xq-away-i" aria-hidden>🔒</div>
            <b>ข้อสอบถูกซ่อนไว้</b>
            <p>คุณออกจากหน้าข้อสอบ ระบบบันทึกการออกจากหน้าไว้ให้ HR ทราบ{left !== null ? ' และเวลายังนับต่อ' : ''}</p>
            <button type="button" className="xbtn primary wide" onClick={() => { setAway(false); if (awaySince.current) { const ms = Date.now() - awaySince.current; awaySince.current = 0; beacon({ ms }); } }}>กลับมาทำข้อสอบต่อ</button>
          </div>
        </div>
      )}
      <header className="xq-top">
        <div className="xq-top-in">
          <button type="button" className="xq-count" onClick={() => setNavOpen(true)} aria-label="ดูทุกข้อ">
            ข้อ <b>{idx + 1}</b> จาก {total}
            <span className="xq-caret" aria-hidden>▾</span>
          </button>
          <span className="xq-subject">{subject}</span>
          {left !== null && <span className={`xq-timer ${left < 60000 ? 'low' : ''} ${left < 10000 ? 'last' : ''}`} aria-label="เวลาที่เหลือ">{mm}:{String(ss).padStart(2, '0')}</span>}
        </div>
        <div className="xq-seg" aria-hidden>
          {questions.map((qq, i) => <span key={qq.id} className={`${isAnswered(qq) ? 'done' : ''} ${i === idx ? 'cur' : ''}`} />)}
        </div>
      </header>

      <div className="xq-layout">
        <main className="xq-main" key={q.id}>
          <p className="xq-type">{TYPE_HINT[q.type] || 'เขียนตอบ'}<span>{q.points} คะแนน</span></p>
          <h2 className="xq-body">{q.body}</h2>
          {q.img && q.type !== 'draw' && (
            <button type="button" className="xq-imgbtn" onClick={() => setZoom(q.img)} aria-label="ขยายภาพประกอบคำถาม">
              <img className="xq-img" src={q.img} alt="ภาพประกอบคำถาม" />
              <span className="xq-zoomhint" aria-hidden>🔍 แตะเพื่อขยาย</span>
            </button>
          )}
          {q.type === 'match' ? (
            <MatchQ left={q.left} right={q.right} value={answers[q.id] || {}} onChange={(v) => choose(q.id, v)} />
          ) : q.type === 'select' ? (
            <SelectQ segs={q.segs} value={answers[q.id] || []} onChange={(v) => choose(q.id, v)} />
          ) : q.type === 'draw' ? (
            <DrawQ img={q.img} value={answers[q.id] || ''} onChange={(v) => choose(q.id, v)} />
          ) : q.type === 'mc' ? (
            <div className={`xq-choices ${q.choices.some((c) => c && typeof c === 'object' && c.img) ? 'imgs' : ''}`} role="radiogroup" aria-label={`ตัวเลือกข้อ ${idx + 1}`}>
              {q.choices.map((c, j) => {
                const on = answers[q.id] === j;
                return (
                  <button key={j} type="button" role="radio" aria-checked={on} className={`xq-choice ${on ? 'on' : ''}`} onClick={() => choose(q.id, j)}>
                    <span className="xq-letter">{TH[j]}</span>
                    <span className="xq-ctext">{typeof c === 'object' && c ? <Item v={c} className="xq-cimg" /> : c}</span>
                    {c && typeof c === 'object' && c.img && (
                      <span role="button" tabIndex={0} className="xq-czoom" aria-label={`ขยายภาพตัวเลือก ${TH[j]}`}
                        onClick={(e) => { e.stopPropagation(); setZoom(c.img); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setZoom(c.img); } }}>🔍</span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="xq-essay">
              <textarea rows={9} value={answers[q.id] || ''} onChange={(e) => choose(q.id, e.target.value)} placeholder="พิมพ์คำตอบของคุณ" aria-label={`คำตอบข้อ ${idx + 1}`} />
              <span>{(answers[q.id] || '').length} ตัวอักษร</span>
            </div>
          )}
        </main>
        <aside className="xq-side">{Grid}</aside>
      </div>

      <footer className="xq-bar">
        <div className="xq-bar-in">
          <div className="xq-bar-btns">
            <button type="button" className="xbtn ghost" onClick={() => go(idx - 1)} disabled={idx === 0}>ก่อนหน้า</button>
            {last
              ? <button type="button" className="xbtn primary" onClick={() => setReview(true)}>ตรวจทานและส่ง</button>
              : <button type="button" className="xbtn primary" onClick={() => go(idx + 1)}>{isAnswered(q) ? 'ข้อถัดไป' : 'ข้ามไปข้อถัดไป'}</button>}
          </div>
        </div>
      </footer>

      {navOpen && (
        <div className="xs-bg" onMouseDown={(e) => e.target === e.currentTarget && setNavOpen(false)}>
          <div className="xs" role="dialog" aria-label="ไปยังข้อ">
            <button type="button" className="xs-x" onClick={() => setNavOpen(false)} aria-label="ปิด">✕</button>
            {Grid}
          </div>
        </div>
      )}

      {review && (
        <div className="xs-bg" onMouseDown={(e) => e.target === e.currentTarget && !busy && setReview(false)}>
          <div className="xs" role="dialog" aria-label="ตรวจทานก่อนส่ง">
            <h2 className="xs-h">{missing.length ? `ยังเหลือ ${missing.length} ข้อที่ยังไม่ได้ตอบ` : 'ตอบครบทุกข้อแล้ว'}</h2>
            <p className="xs-p">{missing.length ? 'แตะเลขข้อเพื่อกลับไปตอบ หรือส่งตามนี้ก็ได้ ข้อที่ไม่ได้ตอบจะได้ 0 คะแนน' : 'ส่งแล้วจะแก้ไขคำตอบไม่ได้ ตรวจทานให้เรียบร้อยก่อนนะ'}</p>
            {missing.length > 0 && (
              <div className="xg-grid" style={{ marginBottom: 18 }}>
                {missing.map((i) => <button key={i} type="button" className="xg-n" onClick={() => { setReview(false); go(i); }}>{i + 1}</button>)}
              </div>
            )}
            {err && <div className="xs-err">{err}</div>}
            <div className="xs-actions">
              <button type="button" className="xbtn ghost" onClick={() => setReview(false)} disabled={busy}>กลับไปแก้ไข</button>
              <button type="button" className="xbtn primary" onClick={submit} disabled={busy}>{busy ? 'กำลังส่ง…' : 'ส่งคำตอบ'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Full-screen image: pinch or +/− to zoom, drag to move, double-tap to toggle. The name watermark stays on top. */
function ZoomView({ src, onClose }) {
  const [s, setS] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const pts = useRef(new Map());
  const start = useRef(null);
  const lastTap = useRef(0);
  const clamp = (v) => Math.max(1, Math.min(5, v));
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = o; };
  }, [onClose]);
  const set = (v) => { const n = clamp(v); setS(n); if (n === 1) setPos({ x: 0, y: 0 }); };
  const down = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.current.values()];
    if (p.length === 2) start.current = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s, pos };
    else if (p.length === 1) {
      start.current = { x: e.clientX, y: e.clientY, pos };
      const now = Date.now();
      if (now - lastTap.current < 300) set(s > 1 ? 1 : 2.5);
      lastTap.current = now;
    }
  };
  const move = (e) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.current.values()];
    if (p.length === 2 && start.current?.d) set(start.current.s * (Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) / start.current.d));
    else if (p.length === 1 && start.current && !start.current.d && s > 1)
      setPos({ x: start.current.pos.x + e.clientX - start.current.x, y: start.current.pos.y + e.clientY - start.current.y });
  };
  const up = (e) => { pts.current.delete(e.pointerId); start.current = null; };
  return (
    <div className="xz" role="dialog" aria-modal="true" aria-label="ภาพขยาย">
      <div className="xz-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onWheel={(e) => set(s * (e.deltaY < 0 ? 1.15 : 0.87))}>
        <img src={src} alt="ภาพขยาย" draggable={false} style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${s})` }} />
      </div>
      <div className="xz-bar">
        <button type="button" onClick={() => set(s / 1.4)} disabled={s <= 1} aria-label="ย่อ">−</button>
        <span>{Math.round(s * 100)}%</span>
        <button type="button" onClick={() => set(s * 1.4)} disabled={s >= 5} aria-label="ขยาย">+</button>
        <button type="button" className="xz-close" onClick={onClose}>ปิด</button>
      </div>
      <p className="xz-tip">ใช้สองนิ้วถ่าง หรือแตะสองครั้งเพื่อขยาย · ลากเพื่อเลื่อนดู</p>
    </div>
  );
}

function fmt(n) { const v = Number(n); return Number.isInteger(v) ? v : v.toFixed(1); }
