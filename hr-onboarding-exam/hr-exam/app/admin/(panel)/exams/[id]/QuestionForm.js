'use client';
import { useState } from 'react';
import { api, Modal } from '@/components/ui';
import { QTYPES } from '@/lib/stage';
import { parseSelect } from '@/lib/qselect';
import PicIcon from '@/components/PicIcon';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];
const norm = (c) => (c && typeof c === 'object' ? { t: c.t || '', img: c.img || null } : { t: c || '', img: null });
const out = (c) => (c.img ? { t: c.t.trim(), img: c.img } : c.t.trim());
const filled = (c) => !!(c.t.trim() || c.img);

/** Shrink a picked photo to at most 1000 px and JPEG, so it stays small enough to store with the question. */
export async function pickImage(file) {
  if (!file) return null;
  if (!/^image\//.test(file.type)) throw new Error('เลือกไฟล์รูปภาพเท่านั้น');
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('เปิดรูปนี้ไม่ได้')); i.src = url; });
  const scale = Math.min(1, 1000 / Math.max(im.naturalWidth, im.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(im.naturalWidth * scale); c.height = Math.round(im.naturalHeight * scale);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

function ImgPick({ value, onChange, label = 'ใส่รูป', small }) {
  const [err, setErr] = useState('');
  return (
    <span className={`imgpick ${small ? 'sm' : ''}`}>
      {value ? (
        <span className="imgpick-has">
          <img src={value} alt="" />
          <button type="button" className="pic-x" title="ลบรูป" aria-label="ลบรูป" onClick={() => onChange(null)}>×</button>
        </span>
      ) : (
        <label className={`pic-btn ${small ? 'icon' : ''}`} title={label}>
          <input type="file" accept="image/*" hidden onChange={async (e) => {
            setErr('');
            try { onChange(await pickImage(e.target.files?.[0])); } catch (x) { setErr(x.message); }
            e.target.value = '';
          }} /><PicIcon size={small ? 20 : 18} />{!small && <span>{label}</span>}
        </label>
      )}
      {err && <span className="small" style={{ color: 'var(--bad)' }}>{err}</span>}
    </span>
  );
}

export default function QuestionForm({ q, examId, onClose, onSaved }) {
  const [f, setF] = useState(() => ({
    ...q,
    choices: (q.choices && q.choices.length ? q.choices : ['', '', '', '']).map(norm),
    pairs: (q.extra?.pairs || [{}, {}, {}]).map((p) => ({ l: norm(p.l), r: norm(p.r) })),
    text: q.extra?.text || '',
    img: q.media?.img || null,
  }));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const isNew = !q.id;
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const setChoice = (i, patch) => set({ choices: f.choices.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const setPair = (i, side, patch) => set({ pairs: f.pairs.map((p, j) => (j === i ? { ...p, [side]: { ...p[side], ...patch } } : p)) });
  const segs = f.qtype === 'select' ? parseSelect(f.text) : [];

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    const payload = { exam_id: examId, qtype: f.qtype, body: f.body, points: f.points, guideline: f.guideline || '', media: f.img ? { img: f.img } : null };
    if (f.qtype === 'mc') {
      const noKey = f.correct_index === null || f.correct_index === undefined;
      if (noKey && !confirm('บันทึกโดยยังไม่เลือกเฉลย?\n\nข้อนี้จะขึ้นป้าย "รอเฉลย" พนักงานสอบได้ตามปกติ แต่คะแนนของคนที่ทำข้อนี้จะยังไม่สรุป จนกว่าจะเลือกเฉลย แล้วระบบจะคิดคะแนนให้ทุกคนอัตโนมัติ')) { setBusy(false); return; }
      if (!noKey && !filled(f.choices[f.correct_index] || { t: '' })) { setErr('ตัวเลือกที่เป็นเฉลยต้องไม่ว่าง'); setBusy(false); return; }
      payload.choices = f.choices.filter(filled).map(out);
      payload.correct_index = noKey ? null : f.correct_index - f.choices.slice(0, f.correct_index).filter((c) => !filled(c)).length;
    }
    if (f.qtype === 'match') payload.extra = { pairs: f.pairs.filter((p) => filled(p.l) && filled(p.r)).map((p) => ({ l: out(p.l), r: out(p.r) })) };
    if (f.qtype === 'select') payload.extra = { text: f.text };
    try {
      await api(isNew ? '/api/admin/questions' : `/api/admin/questions/${q.id}`, isNew ? 'POST' : 'PUT', payload);
      onSaved();
    } catch (x) { setErr(x.message); setBusy(false); }
  };

  return (
    <Modal title={isNew ? 'เพิ่มข้อสอบ' : 'แก้ไขข้อสอบ'} onClose={onClose} wide>
      {!isNew && q.answered > 0 && <div className="alert warn small">ข้อนี้ใช้สอบไปแล้ว {q.answered} ครั้ง การแก้เฉลยจะไม่คำนวณคะแนนเดิมใหม่</div>}
      <form onSubmit={submit}>
        <div className="qtypes">
          {Object.entries(QTYPES).map(([k, t]) => (
            <button key={k} type="button" className={`qtype ${f.qtype === k ? 'on' : ''}`}
              onClick={() => set({ qtype: k, points: t.auto ? (f.qtype && QTYPES[f.qtype]?.auto ? f.points : 1) : (QTYPES[f.qtype]?.auto ? 5 : f.points) })}>
              {t.label}<small>{t.auto ? 'ระบบตรวจ' : 'ผู้ตรวจให้คะแนน'}</small>
            </button>
          ))}
        </div>

        <label className="f"><span>{f.qtype === 'select' ? 'คำสั่ง *' : f.qtype === 'draw' ? 'คำสั่ง / สถานการณ์ *' : 'คำถาม / สถานการณ์ *'}</span>
          <textarea rows={3} value={f.body} onChange={(e) => set({ body: e.target.value })} required
            placeholder={f.qtype === 'select' ? 'เช่น ขีดเส้นใต้ขั้นตอนที่ถูกต้องในข้อความด้านล่าง' : f.qtype === 'draw' ? 'เช่น วงจุดที่ไม่ปลอดภัยในภาพ' : ''} /></label>
        <div className="f"><span className="small muted">{f.qtype === 'draw' ? 'รูปที่ให้พนักงานวาด/วงทับ (เว้นว่าง = กระดาษเปล่า)' : 'รูปประกอบคำถาม (ไม่บังคับ)'}</span><ImgPick value={f.img} onChange={(img) => set({ img })} /></div>

        {f.qtype === 'mc' && (
          <div className="f">
            <span className="small muted">ตัวเลือก (แตะวงกลมเพื่อเลือกเฉลย หรือเว้นไว้ใส่ทีหลังได้ · ใส่รูปแทนข้อความได้ สำหรับข้อ "เลือกรูปภาพ")</span>
            {f.choices.map((c, i) => (
              <div key={i} className="qf-choice">
                <input type="radio" name="correct" checked={f.correct_index === i} onChange={() => set({ correct_index: i })} title="เฉลย" />
                <b>{TH[i]}.</b>
                <input type="text" value={c.t} onChange={(e) => setChoice(i, { t: e.target.value })} placeholder={c.img ? 'คำบรรยายรูป (ไม่บังคับ)' : `ตัวเลือก ${TH[i]}`} />
                <ImgPick small value={c.img} onChange={(img) => setChoice(i, { img })} label="รูป" />
                {f.choices.length > 2 && <button type="button" className="btn ghost sm" onClick={() => set({ choices: f.choices.filter((_, j) => j !== i), correct_index: f.correct_index === i ? 0 : f.correct_index > i ? f.correct_index - 1 : f.correct_index })}>✕</button>}
              </div>
            ))}
            {f.choices.length < 6 && <button type="button" className="btn ghost sm" onClick={() => set({ choices: [...f.choices, { t: '', img: null }] })}>+ ตัวเลือก</button>}
          </div>
        )}

        {f.qtype === 'match' && (
          <div className="f">
            <span className="small muted">ใส่เป็นคู่ที่ถูกต้อง ซ้าย ↔ ขวา ระบบจะสลับลำดับฝั่งขวาให้พนักงานโยงเส้นเอง (ใส่รูปได้ทั้งสองฝั่ง)</span>
            {f.pairs.map((p, i) => (
              <div key={i} className="qf-pair">
                <b>{i + 1}</b>
                <div className="qf-side"><input type="text" value={p.l.t} onChange={(e) => setPair(i, 'l', { t: e.target.value })} placeholder="ฝั่งซ้าย" /><ImgPick small value={p.l.img} onChange={(img) => setPair(i, 'l', { img })} label="รูป" /></div>
                <span aria-hidden>↔</span>
                <div className="qf-side"><input type="text" value={p.r.t} onChange={(e) => setPair(i, 'r', { t: e.target.value })} placeholder="คู่ที่ถูก (ฝั่งขวา)" /><ImgPick small value={p.r.img} onChange={(img) => setPair(i, 'r', { img })} label="รูป" /></div>
                {f.pairs.length > 2 && <button type="button" className="btn ghost sm" onClick={() => set({ pairs: f.pairs.filter((_, j) => j !== i) })}>✕</button>}
              </div>
            ))}
            {f.pairs.length < 10 && <button type="button" className="btn ghost sm" onClick={() => set({ pairs: [...f.pairs, { l: { t: '', img: null }, r: { t: '', img: null } }] })}>+ เพิ่มคู่</button>}
            <span className="small muted">คะแนนคิดตามสัดส่วนคู่ที่โยงถูก</span>
          </div>
        )}

        {f.qtype === 'select' && (
          <div className="f">
            <span className="small muted">ข้อความ — ใส่คำที่ให้เลือกใน <b>[วงเล็บ]</b> และคำที่ถูกใน <b>[*วงเล็บมีดอกจัน*]</b></span>
            <textarea rows={5} value={f.text} onChange={(e) => set({ text: e.target.value })}
              placeholder="เช่น ก่อนเข้าห้องผ่าตัด พนักงานต้อง [*ล้างมือ*] [ดื่มน้ำ] และ [*สวมหมวกคลุมผม*] ทุกครั้ง" />
            {segs.some((s) => s.sel) && (
              <div className="qf-preview">
                <span className="small muted">ตัวอย่างที่พนักงานเห็น (สีเขียว = คำตอบที่ถูก)</span>
                <p>{segs.map((s, i) => (s.sel ? <u key={i} className={s.ok ? 'ok' : ''}>{s.t}</u> : <span key={i}>{s.t}</span>))}</p>
              </div>
            )}
            <span className="small muted">คะแนนคิดตามสัดส่วนคำที่เลือกถูก เลือกผิดจะหักคืน</span>
          </div>
        )}

        <div className="grid g2">
          <label className="f"><span>คะแนน</span><input type="number" min="0.5" step="0.5" value={f.points} onChange={(e) => set({ points: e.target.value })} /></label>
        </div>
        {!QTYPES[f.qtype]?.auto && <label className="f"><span>แนวคำตอบ / เกณฑ์ให้คะแนน (เห็นเฉพาะ HR ตอนตรวจ)</span><textarea rows={2} value={f.guideline || ''} onChange={(e) => set({ guideline: e.target.value })} /></label>}
        {err && <div className="alert bad">{err}</div>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>ยกเลิก</button>
          <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </form>
    </Modal>
  );
}
