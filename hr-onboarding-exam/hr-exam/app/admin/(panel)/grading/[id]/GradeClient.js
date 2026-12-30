'use client';
import { parseSelect } from '@/lib/qselect';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/components/ui';
import { thDateTime, fmtScore, STATUS_TH, awayText } from '@/lib/util';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

export default function GradeClient({ a, answers, grader = false, hr = false, past = [] }) {
  const router = useRouter();
  const essays = answers.filter((x) => x.essay_text !== null);
  const mcs = answers.filter((x) => x.essay_text === null);
  const [scores, setScores] = useState(() => Object.fromEntries(essays.map((x) => [x.id, x.score === null ? '' : String(Number(x.score))])));
  const [fulls, setFulls] = useState(() => Object.fromEntries(essays.map((x) => [x.id, String(Number(x.max_points))])));
  const [comments, setComments] = useState(() => Object.fromEntries(essays.map((x) => [x.id, x.grader_comment || ''])));
  const [note, setNote] = useState(a.grader_note || '');
  const [showMc, setShowMc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [back, setBack] = useState('');
  // a grader's scores waiting for HR: HR reads them and confirms or sends back, nobody edits here
  const reviewing = a.status === 'submitted' && a.hr_pending && hr;
  const locked = reviewing || (!hr && (a.status === 'graded' || (a.key_pending && a.essays_ok)));
  const decide = async (action) => {
    if (action === 'return' && !back.trim()) { setErr('เขียนหมายเหตุถึงผู้ตรวจก่อนส่งกลับ'); return; }
    setBusy(true); setErr('');
    try { await api(`/api/admin/grade/${a.id}`, 'POST', { action, note: back }); router.push('/admin/grading'); router.refresh(); }
    catch (e) { setErr(e.message); setBusy(false); }
  };

  const mcScore = Number(a.mc_score || 0);
  const essayScore = essays.reduce((s, x) => s + (Number(scores[x.id]) || 0), 0);
  const fullOf = (x) => Number(fulls[x.id]) || 0;
  const essayMax = essays.reduce((s, x) => s + fullOf(x), 0);
  const max = Number(a.mc_max || 0) + essayMax;
  const total = mcScore + essayScore;
  const pct = max ? (total / max) * 100 : 0;
  const over = essays.find((x) => scores[x.id] !== '' && (Number(scores[x.id]) > fullOf(x) || !(fullOf(x) > 0)));
  const allScored = essays.every((x) => scores[x.id] !== '') && !over;

  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api(`/api/admin/grade/${a.id}`, 'POST', {
        scores: essays.map((x) => ({ answerId: x.id, score: scores[x.id], max: fulls[x.id], comment: comments[x.id] })),
        note,
      });
      router.push('/admin/grading');
      router.refresh();
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  return (
    <>
      <div className="topbar">
        <div>
          <div className="small"><Link href="/admin/grading">← ตรวจข้อสอบ</Link></div>
          <h1>{a.full_name} <span className="muted" style={{ fontSize: 15 }}>{a.emp_code}</span></h1>
          <div className="muted small">{a.title} · {a.department || '-'} {a.position && `· ${a.position}`} · ส่งเมื่อ {thDateTime(a.submitted_at)}</div>
        </div>
        <div className="spacer" />
        {!grader && [7, 30, 60, 90, 119].includes(a.milestone_day) && <Link className="btn ghost" href={`/admin/eval/${a.employee_id}?stage=${a.milestone_day}`}>กรอกแบบประเมิน {a.milestone_day} วัน</Link>}
        {a.status === 'submitted' && a.hr_pending ? <span className="pill warn">รอ HR ยืนยันคะแนน</span> : <span className={`pill ${a.status}`}>{STATUS_TH[a.status]}</span>}
      </div>

      {a.status === 'submitted' && a.hr_pending && (
        <div className="alert warn">
          <b>{a.graded_by || 'ผู้ตรวจ'}</b> ให้คะแนนแล้ว{a.scored_at ? ` เมื่อ ${thDateTime(a.scored_at)}` : ''} ·{' '}
          {hr ? 'ตรวจทานคะแนนด้านล่าง แล้วกด "ยืนยันคะแนน" หรือ "ส่งกลับให้ผู้ตรวจ" ด้านล่างสุด' : 'ส่งให้ HR ยืนยันแล้ว แก้คะแนนได้จนกว่า HR จะกดยืนยัน'}
        </div>
      )}
      {past.length > 0 && (
        <div className="card" style={{ padding: '12px 16px' }}>
          <b>ประวัติการสอบ</b> <span className="muted small">· ตอนนี้เป็นครั้งที่ {a.attempt} (สอบซ่อมครั้งที่ {a.attempt - 1}) · ผลที่ใช้คือครั้งล่าสุด</span>
          <div className="tw" style={{ marginTop: 8 }}><table className="t resp">
            <thead><tr><th>ครั้งที่</th><th>คะแนน</th><th>ผล</th><th>ส่งคำตอบ</th><th>ส่งสอบซ่อมโดย</th></tr></thead>
            <tbody>{past.map((p) => (
              <tr key={p.id}>
                <td className="cell-main">ครั้งที่ {p.attempt}</td>
                <td data-label="คะแนน">{fmtScore(p.total_score)} / {fmtScore(p.max_score)}{Number(p.max_score) > 0 ? ` (${Math.round((Number(p.total_score) / Number(p.max_score)) * 100)}%)` : ''}</td>
                <td data-label="ผล"><span className={`pill ${p.passed ? 'ok' : 'bad'}`}>{p.passed ? 'ผ่าน' : 'ไม่ผ่าน'}</span></td>
                <td data-label="ส่งคำตอบ" className="small">{p.submitted_at ? thDateTime(p.submitted_at) : '-'}</td>
                <td data-label="ส่งสอบซ่อมโดย" className="small">{p.retake_by || '-'}{p.retake_note ? ` · ${p.retake_note}` : ''}</td>
              </tr>))}
              <tr><td className="cell-main">ครั้งที่ {a.attempt} (ล่าสุด)</td><td data-label="คะแนน">{a.status === 'graded' ? `${fmtScore(a.total_score)} / ${fmtScore(a.max_score)}` : 'ยังไม่สรุป'}</td>
                <td data-label="ผล">{a.status === 'graded' ? <span className={`pill ${a.passed ? 'ok' : 'bad'}`}>{a.passed ? 'ผ่าน' : 'ไม่ผ่าน'}</span> : <span className="pill sent">{STATUS_TH[a.status]}</span>}</td>
                <td data-label="ส่งคำตอบ" className="small">{a.submitted_at ? thDateTime(a.submitted_at) : '-'}</td><td /></tr>
            </tbody></table></div>
        </div>
      )}
      {a.away_count > 0 && (
        <div className={`alert ${a.away_count >= 3 || Number(a.away_ms) >= 60000 ? 'bad' : 'warn'} small`}>
          ⚠ ระหว่างทำข้อสอบ ผู้สอบออกจากหน้าข้อสอบ {awayText(a.away_count, a.away_ms)} (สลับไปแอปหรือหน้าอื่น)
        </div>
      )}
      {a.status === 'submitted' && a.key_pending && (
        <div className="alert warn small">มีข้อตัวเลือกที่ยังไม่มีเฉลย คะแนนชุดนี้จะสรุปเมื่อ HR เลือกเฉลยครบ (ระบบคิดคะแนนให้อัตโนมัติ){a.essays_ok ? ' · ข้อเขียนตรวจเสร็จแล้ว' : ''}</div>
      )}
      {a.status === 'submitted' && !a.hr_pending && a.hr_return_note && (
        <div className="alert bad"><b>HR ส่งกลับให้ตรวจใหม่:</b> {a.hr_return_note}</div>
      )}
      {a.status === 'graded' && a.hr_checked_by && a.hr_checked_by !== a.graded_by && (
        <div className="alert ok small">ผู้ตรวจ: {a.graded_by} · HR ยืนยันคะแนนโดย {a.hr_checked_by}</div>
      )}

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="stat"><div className="n">{fmtScore(mcScore)}<span className="muted" style={{ fontSize: 15 }}> / {fmtScore(a.mc_max)}</span></div><div className="l">ปรนัย (ตรวจอัตโนมัติ)</div></div>
        <div className="stat"><div className="n">{fmtScore(essayScore)}<span className="muted" style={{ fontSize: 15 }}> / {fmtScore(essayMax)}</span></div><div className="l">อัตนัย (ผู้ตรวจให้คะแนน)</div></div>
        <div className="stat"><div className="n">{fmtScore(total)}<span className="muted" style={{ fontSize: 15 }}> / {fmtScore(max)}</span></div><div className="l">รวม ({pct.toFixed(1)}%)</div></div>
        <div className={`stat`}><div className="n" style={{ color: allScored ? (pct >= a.pass_percent ? 'var(--ok)' : 'var(--bad)') : 'var(--muted)' }}>
          {allScored ? (pct >= a.pass_percent ? 'ผ่าน' : 'ไม่ผ่าน') : '—'}</div><div className="l">เกณฑ์ผ่าน {a.pass_percent}%</div></div>
      </div>

      {essays.length > 0 && <h2>ข้อเขียน (ผู้ตรวจให้คะแนน)</h2>}
      {essays.map((x, i) => (
        <div key={x.id} className="card">
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ fontWeight: 600, whiteSpace: 'pre-wrap', flex: 1 }}>{i + 1}. {x.body}</div>
            <span className="muted small">เต็ม {fmtScore(fullOf(x))} คะแนน</span>
          </div>
          {x.guideline && <div className="alert info small" style={{ marginTop: 8 }}>แนวคำตอบ: {x.guideline}</div>}
          {x.qtype !== 'draw' && x.media?.img && <img className="q-thumb" src={x.media.img} alt="" />}
          {x.qtype === 'draw' ? (
            x.answer_json?.img
              ? <a href={x.answer_json.img} target="_blank" rel="noreferrer"><img className="g-draw" src={x.answer_json.img} alt="ภาพที่พนักงานวาด" /></a>
              : <div className="muted" style={{ margin: '10px 0' }}>(ไม่ได้วาด)</div>
          ) : (
            <div style={{ background: '#f8fafc', border: '1px solid var(--line)', borderRadius: 8, padding: 12, margin: '10px 0', whiteSpace: 'pre-wrap', minHeight: 50 }}>
              {x.essay_text?.trim() ? x.essay_text : <span className="muted">(ไม่ได้ตอบ)</span>}
            </div>
          )}
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="f" style={{ width: 120, marginBottom: 0 }}><span>คะแนนเต็มข้อนี้</span>
              <input type="number" min="0.5" step="0.5" value={fulls[x.id]} disabled={locked}
                onChange={(e) => setFulls({ ...fulls, [x.id]: e.target.value })} />
            </label>
            <label className="f" style={{ width: 130, marginBottom: 0 }}><span>คะแนนที่ได้ (0–{fmtScore(fullOf(x))})</span>
              <input type="number" min="0" max={fullOf(x)} step="0.5" value={scores[x.id]} disabled={locked}
                style={Number(scores[x.id]) > fullOf(x) ? { borderColor: 'var(--bad)' } : undefined}
                onChange={(e) => setScores({ ...scores, [x.id]: e.target.value })} />
            </label>
            {!locked && <div className="row" style={{ marginBottom: 2 }}>
              {[0, 0.5, 1].map((r) => (
                <button key={r} type="button" className="btn ghost sm" onClick={() => setScores({ ...scores, [x.id]: String(fullOf(x) * r) })}>
                  {r === 0 ? '0' : r === 1 ? 'เต็ม' : 'ครึ่ง'}
                </button>
              ))}
            </div>}
            <label className="f" style={{ flex: 1, minWidth: 200, marginBottom: 0 }}><span>ความเห็น (ไม่บังคับ)</span>
              <input type="text" disabled={locked} value={comments[x.id]} onChange={(e) => setComments({ ...comments, [x.id]: e.target.value })} />
            </label>
          </div>
        </div>
      ))}

      <div className="card">
        <a href="#" onClick={(e) => { e.preventDefault(); setShowMc(!showMc); }}>{showMc ? '▾' : '▸'} ดูคำตอบข้อที่ระบบตรวจ ({mcs.filter((x) => x.is_correct).length}/{mcs.length} ข้อถูกทั้งหมด)</a>
        {showMc && mcs.map((x, i) => (
          <div key={x.id} className="qcard" style={{ marginTop: 10 }}>
            <div className="meta"><b>{i + 1}.</b> <span className={`pill ${x.is_correct ? 'ok' : Number(x.score) > 0 ? 'warn' : 'bad'}`}>{x.is_correct ? 'ถูก' : Number(x.score) > 0 ? `ได้บางส่วน ${fmtScore(x.score)}/${fmtScore(x.max_points)}` : 'ผิด'}</span></div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{x.body}</div>
            <AutoAnswer x={x} />
          </div>
        ))}
      </div>

      {reviewing && (
        <div className="card">
          <h2>HR ตรวจทานคะแนน</h2>
          {a.grader_note && <p className="small">ความเห็นโดยรวมของผู้ตรวจ: {a.grader_note}</p>}
          <label className="f"><span>หมายเหตุถึงผู้ตรวจ (ใช้เมื่อส่งกลับ)</span><input type="text" value={back} onChange={(e) => setBack(e.target.value)} placeholder="เช่น ข้อ 2 ให้คะแนนสูงไป ตรวจตามแนวคำตอบอีกครั้ง" /></label>
          {err && <div className="alert bad">{err}</div>}
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn ghost" disabled={busy} onClick={() => decide('return')}>ส่งกลับให้ผู้ตรวจ</button>
            <button className="btn lg" disabled={busy} onClick={() => decide('confirm')}>{busy ? 'กำลังบันทึก…' : `ยืนยันคะแนน ${fmtScore(total)}/${fmtScore(max)}`}</button>
          </div>
        </div>
      )}
      {!locked && ['submitted', 'graded'].includes(a.status) && (
        <div className="card">
          <div className="grid g2">
            <p className="small muted" style={{ margin: 0 }}>บันทึกชื่อผู้ตรวจตามบัญชีที่เข้าสู่ระบบ</p>
            <label className="f"><span>ความเห็นโดยรวม</span><input type="text" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          </div>
          {err && <div className="alert bad">{err}</div>}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            {over ? <span className="small" style={{ color: 'var(--bad)' }}>มีข้อที่คะแนนที่ได้เกินคะแนนเต็ม หรือคะแนนเต็มยังไม่ได้ใส่</span>
              : !allScored && <span className="muted small">กรอกคะแนนอัตนัยให้ครบทุกข้อก่อนบันทึก</span>}
            <button className="btn lg" disabled={busy || !allScored} onClick={save}>{busy ? 'กำลังบันทึก…' : a.status === 'graded' ? 'บันทึกการแก้ไขคะแนน' : hr ? 'บันทึกผลการตรวจ' : a.hr_pending ? 'บันทึกการแก้ไข (ส่ง HR ยืนยัน)' : 'บันทึกและส่งให้ HR ยืนยัน'}</button>
          </div>
        </div>
      )}
    </>
  );
}

const label = (c) => (c && typeof c === 'object' ? (c.t || '[รูปภาพ]') : c);
/** What the employee answered on a system-graded question, with the key next to it. */
function AutoAnswer({ x }) {
  if (x.qtype === 'match') {
    const pairs = x.extra?.pairs || [];
    const links = x.answer_json?.links || {};
    return (
      <ul className="small q-pairs">
        {pairs.map((p, i) => {
          const got = links[i];
          const ok = got === i;
          return <li key={i}>{label(p.l)} → {got === null || got === undefined ? <span className="muted">ไม่ได้โยง</span> : <span style={{ color: ok ? 'var(--ok)' : 'var(--bad)' }}>{label(pairs[got]?.r)}</span>}{!ok && <> · ที่ถูก: <span style={{ color: 'var(--ok)' }}>{label(p.r)}</span></>}</li>;
        })}
      </ul>
    );
  }
  if (x.qtype === 'select') {
    const picks = new Set(x.answer_json?.picks || []);
    return (
      <p className="small q-sel">{parseSelect(x.extra?.text).map((sg, i) => (sg.sel
        ? <u key={i} className={`${sg.ok ? 'ok' : ''} ${picks.has(i) ? 'picked' : ''}`} title={picks.has(i) ? 'พนักงานเลือก' : ''}>{sg.t}</u>
        : <span key={i}>{sg.t}</span>))}
        <br /><span className="muted">ขีดเส้นทึบ = พนักงานเลือก · สีเขียว = คำที่ถูก</span></p>
    );
  }
  return (
    <div className="small" style={{ marginTop: 4 }}>
      ตอบ: {x.choice_index === null ? <span className="muted">ไม่ได้ตอบ</span> : label((x.choices || [])[x.choice_index])}
      {x.correct_index === null || x.correct_index === undefined
        ? <> · <span className="pill warn">รอเฉลย</span></>
        : !x.is_correct && <> · เฉลย: <span style={{ color: 'var(--ok)' }}>{label((x.choices || [])[x.correct_index])}</span></>}
    </div>
  );
}
