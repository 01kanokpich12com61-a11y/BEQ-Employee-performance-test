'use client';
import { useState } from 'react';

// Box where the employee writes "ความเห็นสำหรับพนักงาน" for the probation evaluation form.
export default function EmployeeComment({ token, initial = '' }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const dirty = text.trim() !== saved.trim();

  async function save() {
    setBusy(true); setErr('');
    try {
      const r = await fetch(`/api/exam/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'comment', text }) });
      const j = await r.json();
      if (!r.ok || j.ok === false) throw new Error(j.error || 'บันทึกไม่สำเร็จ');
      setSaved(text);
    } catch (e) { setErr(e.message || 'บันทึกไม่สำเร็จ ลองอีกครั้ง'); }
    setBusy(false);
  }

  return (
    <div className="ec-box">
      <label htmlFor="ec-text" className="ec-label">ความเห็นสำหรับพนักงาน</label>
      <p className="ec-hint">เล่าสั้น ๆ ว่าช่วงที่ผ่านมาได้เรียนรู้อะไร ติดขัดตรงไหน หรืออยากให้ช่วยเรื่องอะไร ข้อความนี้จะอยู่ในแบบประเมินทดลองงาน</p>
      <textarea id="ec-text" rows={5} maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} placeholder="พิมพ์ความเห็นของคุณ" />
      {err && <p className="ec-err">{err}</p>}
      <button type="button" className="xbtn primary wide" disabled={busy || !text.trim() || !dirty} onClick={save}>
        {busy ? 'กำลังบันทึก…' : saved && !dirty ? '✓ บันทึกความเห็นแล้ว' : saved ? 'บันทึกการแก้ไข' : 'บันทึกความเห็น'}
      </button>
    </div>
  );
}
