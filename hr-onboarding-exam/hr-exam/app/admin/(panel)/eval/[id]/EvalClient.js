'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/components/ui';
import { thDate, fmtScore } from '@/lib/util';
import { EVAL_STAGES, CRITERIA, COMMENT_ROLES, ATTEND, totalPercent } from '@/lib/evaluation';
import { withTitle } from '@/lib/util';

const FLOW_TH = { self: 'รอพนักงานเขียนความเห็นและเซ็น', sup1: 'รอหัวหน้าชั้นต้นประเมิน', ack1: 'รอพนักงานเซ็นรับทราบ (ชั้นต้น)', sup2: 'รอหัวหน้าชั้นสูงสุดประเมิน', ack2: 'รอพนักงานเซ็นรับทราบ (ชั้นสูงสุด)', hr: 'รอ HR ตรวจทานและเซ็น', ceo: 'รอ CEO ให้ความเห็นและเซ็น', coo: 'รอ COO พิจารณาผลและเซ็น', ack: 'รอพนักงานเซ็นรับทราบผล', done: 'ประเมินครบทุกขั้นแล้ว' };

const blank = (stage) => ({ stage, absent: '', personal: '', sick: '', other: '', warnings: '', ratings: CRITERIA.map(() => null), result: null, comments: {} });
const fromSaved = (stage, e) => e ? {
  ...blank(stage), ...Object.fromEntries(ATTEND.map(([k]) => [k, e[k] === null ? '' : String(Number(e[k]))])),
  ratings: CRITERIA.map((_, i) => e.ratings?.[i] ?? null), result: e.result, comments: e.comments || {},
} : blank(stage);

export default function EvalClient({ emp, evals, exams, initialStage, stages = EVAL_STAGES }) {
  const router = useRouter();
  const [stage, setStage] = useState(initialStage);
  const [forms, setForms] = useState(() => Object.fromEntries(stages.map((s) => [s, fromSaved(s, evals[s])])));
  const [nick, setNick] = useState(emp.nickname || '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [dirty, setDirty] = useState(false);

  const f = forms[stage];
  const upd = (patch) => { setForms((all) => ({ ...all, [stage]: { ...all[stage], ...patch } })); setDirty(true); setMsg(null); };
  const pct = totalPercent(f.ratings);
  const ex = exams[stage];

  async function save() {
    setBusy(true); setMsg(null);
    const r = await api(`/api/admin/evaluations/${emp.id}`, 'PUT', { ...f, nickname: nick });
    setBusy(false);
    if (r.ok) { setDirty(false); setMsg({ ok: true, t: 'บันทึกแล้ว' }); router.refresh(); }
    else setMsg({ ok: false, t: r.error || 'บันทึกไม่สำเร็จ' });
  }

  return (
    <>
      <div className="topbar">
        <Link href="/admin/employees" className="btn ghost sm">← พนักงาน</Link>
        <h1>แบบประเมินทดลองงาน</h1>
        <div className="spacer" />
        <a className="btn ghost" href={`/admin/print/eval/${emp.id}?stage=${stage}`} target="_blank" rel="noreferrer"
          onClick={(e) => { if (dirty && !confirm('ยังไม่ได้บันทึกการแก้ไข พิมพ์ฉบับที่บันทึกไว้ล่าสุดหรือไม่?')) e.preventDefault(); }}>พิมพ์แบบประเมิน</a>
        <button className="btn" disabled={busy} onClick={save}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
      </div>

      <div className="card ev-head">
        <div><span className="muted small">ชื่อ-นามสกุล</span><b>{withTitle(emp)}</b></div>
        <label><span className="muted small">ชื่อเล่น</span><input type="text" value={nick} maxLength={40} onChange={(e) => { setNick(e.target.value); setDirty(true); }} /></label>
        <div><span className="muted small">ตำแหน่ง / ฝ่าย</span><b>{emp.position || '-'}</b><span className="muted small">{emp.department || '-'}</span></div>
        <div><span className="muted small">วันเริ่มงาน</span><b>{thDate(emp.start_date)}</b><span className="muted small">วันนี้เป็นวันที่ {emp.day_no}</span></div>
      </div>

      <div className="ev-tabs" role="tablist">
        {stages.map((s) => {
          const saved = !!evals[s];
          return (
            <button key={s} type="button" role="tab" aria-selected={s === stage} className={`ev-tab${s === stage ? ' on' : ''}`} onClick={() => { setStage(s); setMsg(null); }}>
              {s} วัน{saved && <span className="ev-dot" aria-label="กรอกแล้ว">✓</span>}
            </button>
          );
        })}
      </div>

      {msg && <div className={`alert ${msg.ok ? 'ok' : 'bad'}`}>{msg.t}</div>}

      {evals[stage]?.flow && (
        <div className={`alert ${evals[stage].flow === 'done' ? 'ok' : 'info'}`} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>ลำดับการประเมิน: <b>{FLOW_TH[evals[stage].flow]}</b> · ลายเซ็นของแต่ละคนจะพิมพ์ลงแบบฟอร์มให้</span>
          <Link className="btn sm" href={`/admin/review/${emp.id}/${stage}`}>{evals[stage].flow === 'hr' ? 'ตรวจทานและเซ็น' : 'ดูขั้นตอน / ลายเซ็น'}</Link>
        </div>
      )}

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>ระยะ {stage} วัน</h2>
          <span className="small muted">
            {!ex ? 'ยังไม่ได้ส่งแบบทดสอบด่านนี้'
              : ex.status === 'graded' ? <>ผลสอบ {fmtScore(ex.total_score)}/{fmtScore(ex.max_score)} · <Link href={`/admin/grading/${ex.id}`}>ดูคำตอบ</Link></>
              : ex.status === 'submitted' ? <>ส่งแล้ว รอตรวจ · <Link href={`/admin/grading/${ex.id}`}>ตรวจ</Link></>
              : 'ส่งแบบทดสอบแล้ว พนักงานยังไม่ได้ทำ'}
          </span>
        </div>
      </div>

      <div className="card">
        <h2>สถิติการมาทำงานและความประพฤติ</h2>
        <div className="ev-att">
          {ATTEND.map(([k, label]) => (
            <label key={k} className="f"><span>{label}</span>
              <input type="number" inputMode="decimal" min="0" step={k === 'warnings' ? 1 : 0.5} value={f[k]} onChange={(e) => upd({ [k]: e.target.value })} /></label>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>รายงานประเมิน</h2>
          <span className="ev-total">{pct === null ? <span className="muted small">ให้คะแนนครบ 10 ข้อเพื่อดูคะแนนรวม</span> : <>คะแนนรวม <b>{pct}%</b> {pct >= 80 ? <span className="pill ok">ประเมินผลต่อได้</span> : <span className="pill warn">ต่ำกว่า 80%</span>}</>}</span>
        </div>
        <p className="small muted">5 ดีมาก · 4 ดี · 3 ปานกลาง · 2 ต้องปรับปรุง (ผ่านเกณฑ์) · 1 ไม่ผ่านเกณฑ์</p>
        <ol className="ev-crit">
          {CRITERIA.map((c, i) => (
            <li key={i}>
              <span>{c}</span>
              <div className="ev-rate" role="radiogroup" aria-label={c}>
                {[5, 4, 3, 2, 1].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={f.ratings[i] === n} className={f.ratings[i] === n ? 'on' : ''}
                    onClick={() => { const r = [...f.ratings]; r[i] = r[i] === n ? null : n; upd({ ratings: r }); }}>{n}</button>
                ))}
              </div>
            </li>
          ))}
        </ol>
        <div className="row" style={{ marginTop: 14 }}>
          <span className="small"><b>สรุปผลการประเมิน</b></span>
          {[...(stage >= 60 ? [['pass', 'ผ่าน']] : []), ['continue', 'ทดลองงานต่อ'], ['fail', 'ไม่ผ่าน']].map(([v, t]) => (
            <label key={v} className="row small"><input type="radio" name="result" checked={f.result === v} onChange={() => upd({ result: v })} /> {t}</label>
          ))}
          {f.result && <button type="button" className="btn ghost sm" onClick={() => upd({ result: null })}>ล้าง</button>}
        </div>
      </div>

      <div className="card">
        <h2>ความเห็น</h2>
        <p className="small muted" style={{ marginTop: -6 }}>ช่อง "ความเห็นสำหรับพนักงาน" พนักงานพิมพ์เองหลังส่งแบบทดสอบ ช่องอื่นเว้นว่างได้ถ้าต้องการให้เขียนด้วยมือบนกระดาษ</p>
        <div className="grid g2">
          {COMMENT_ROLES.map(([k, label]) => (
            <label key={k} className="f"><span>{label}</span>
              <textarea rows={4} maxLength={1500} value={f.comments[k] || ''} onChange={(e) => upd({ comments: { ...f.comments, [k]: e.target.value } })} /></label>
          ))}
        </div>
      </div>

      <div className="actions">
        <button className="btn" disabled={busy} onClick={save}>{busy ? 'กำลังบันทึก…' : `บันทึกระยะ ${stage} วัน`}</button>
      </div>
    </>
  );
}
