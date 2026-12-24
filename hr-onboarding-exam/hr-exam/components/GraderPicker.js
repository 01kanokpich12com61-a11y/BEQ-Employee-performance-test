'use client';
import { useState } from 'react';
import { api } from '@/components/ui';

const ROLE = { grader: 'หัวหน้า', ceo: 'CEO', coo: 'COO', hr: 'HR', admin: 'ผู้ดูแล' };

/**
 * Choose who grades written answers. `inherit` (exam sets only) shows the department's graders
 * that apply when nobody is chosen here.
 */
export default function GraderPicker({ url, action = 'graders', value = [], choices = [], inherit = null, title = 'ผู้ตรวจข้อเขียน', help, who = 'ผู้ตรวจ', emptyText = 'ไม่ได้เลือก HR จะเป็นผู้ตรวจ' }) {
  const [sel, setSel] = useState(value);
  const [saved, setSaved] = useState(value);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const dirty = [...sel].sort().join() !== [...saved].sort().join();
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const save = async () => {
    setBusy(true); setMsg(null);
    try { await api(url, 'PUT', { action, graders: sel }); setSaved(sel); setMsg({ ok: true, t: 'บันทึกแล้ว' }); }
    catch (e) { setMsg({ ok: false, t: e.message }); }
    setBusy(false);
  };
  return (
    <div className="card gp">
      <div className="gp-head">
        <h2>{title}</h2>
        {help && <p className="muted small">{help}</p>}
      </div>
      {choices.length === 0 ? (
        <p className="small muted">ยังไม่มีบัญชีผู้ตรวจ · ผู้ดูแลระบบเพิ่มได้ที่เมนู <b>ผู้ใช้หลังบ้าน</b> (เลือกบทบาท "หัวหน้า / ผู้ตรวจ")</p>
      ) : (
        <div className="gp-chips">
          {choices.map((c) => (
            <button key={c.id} type="button" className={`gp-chip${sel.includes(c.id) ? ' on' : ''}`} onClick={() => toggle(c.id)} aria-pressed={sel.includes(c.id)}>
              <span className="gp-tick" aria-hidden="true">{sel.includes(c.id) ? '✓' : '+'}</span>
              {c.display_name}<small>{ROLE[c.role] || c.role}</small>
            </button>
          ))}
        </div>
      )}
      <div className="row gp-foot">
        <span className="small muted">
          {sel.length
            ? `${who}: ${choices.filter((c) => sel.includes(c.id)).map((c) => c.display_name).join(', ')} · ใครในรายชื่อทำก็ได้`
            : inherit !== null
              ? (inherit.length ? `ไม่ได้เลือก จะใช้ผู้ตรวจของแผนก: ${inherit.join(', ')}` : 'ไม่ได้เลือก และแผนกยังไม่มีผู้ตรวจ HR จะเป็นผู้ตรวจ')
              : emptyText}
        </span>
        <span className="spacer" />
        {msg && <span className={`pill ${msg.ok ? 'ok' : 'bad'}`}>{msg.t}</span>}
        <button type="button" className="btn sm" disabled={busy || !dirty} onClick={save}>{busy ? 'กำลังบันทึก…' : `บันทึก${who}`}</button>
      </div>
    </div>
  );
}
