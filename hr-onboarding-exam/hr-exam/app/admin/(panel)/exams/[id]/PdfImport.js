'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, Modal } from '@/components/ui';
import { parseExamText } from '@/lib/qparse';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

/**
 * Import questions from a PDF (or pasted text): the system splits it into questions,
 * HR checks the text and picks the correct answer for each one, then saves to this exam's bank.
 */
export default function PdfImport({ exam, onClose }) {
  const router = useRouter();
  const [step, setStep] = useState('pick'); // pick | review | done
  const [mode, setMode] = useState('pdf'); // pdf | text
  const [paste, setPaste] = useState('');
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState(null);
  const fileRef = useRef(null);
  const listRef = useRef(null);

  const load = (qs) => {
    if (!qs.length) { setErr('ไม่พบข้อสอบในเอกสารนี้ ตรวจว่าแต่ละข้อขึ้นต้นด้วยเลขข้อ เช่น "1." และตัวเลือกขึ้นต้นด้วย ก. ข. ค. ง.'); return; }
    setItems(qs.map((q, i) => ({ ...q, key: i, keep: true })));
    setStep('review');
  };

  const readPdf = async (file) => {
    if (!file) return;
    setBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/questions/pdf', { method: 'POST', body: fd });
      if (res.status === 401) { location.href = '/?hr=1'; return; }
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'อ่านไฟล์ไม่สำเร็จ');
      load(j.questions);
    } catch (e) { setErr(e.message); }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const upd = (key, patch) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const kept = items.filter((x) => x.keep);
  const missing = kept.filter((x) => x.qtype === 'mc' && (x.correct_index === null || x.correct_index === undefined));
  const bad = kept.filter((x) => !x.body.trim() || (x.qtype === 'mc' && x.choices.filter((c) => c.trim()).length < 2));
  const stats = useMemo(() => ({
    mc: kept.filter((x) => x.qtype === 'mc').length,
    es: kept.filter((x) => x.qtype === 'essay').length,
  }), [kept]);

  const jump = (key) => listRef.current?.querySelector(`[data-k="${key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const save = async () => {
    if (missing.length) { jump(missing[0].key); return; }
    if (bad.length) { jump(bad[0].key); return; }
    setBusy(true); setErr('');
    try {
      const rows = kept.map((x) => x.qtype === 'mc'
        ? { qtype: 'mc', body: x.body.trim(), choices: x.choices.map((c) => c.trim()).filter(Boolean), correct_index: x.correct_index, points: Number(x.points) || 1 }
        : { qtype: 'essay', body: x.body.trim(), points: Number(x.points) || 5, guideline: x.guideline || '' });
      const r = await api('/api/admin/questions/import', 'POST', { exam_id: exam.id, rows });
      setResult(r); setStep('done'); router.refresh();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <Modal title="นำเข้าข้อสอบจาก PDF" onClose={onClose} wide>
      {step === 'pick' && (
        <>
          <div className="seg" role="tablist">
            <button type="button" className={mode === 'pdf' ? 'on' : ''} onClick={() => setMode('pdf')}>อัปโหลด PDF</button>
            <button type="button" className={mode === 'text' ? 'on' : ''} onClick={() => setMode('text')}>วางข้อความ</button>
          </div>
          {mode === 'pdf' ? (
            <label className={`drop ${busy ? 'busy' : ''}`}>
              <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={(e) => readPdf(e.target.files?.[0])} disabled={busy} />
              <b>{busy ? 'กำลังอ่านไฟล์…' : 'เลือกไฟล์ PDF ข้อสอบ'}</b>
              <span className="small muted">ไม่เกิน 4 MB · ระบบจะแยกเป็นข้อ ๆ แล้วให้คุณเลือกเฉลยเองก่อนบันทึก</span>
            </label>
          ) : (
            <>
              <textarea className="paste" rows={12} value={paste} onChange={(e) => setPaste(e.target.value)}
                placeholder={'วางข้อสอบที่นี่ เช่น\n1. คำถามข้อแรก\nก. ตัวเลือก\nข. ตัวเลือก\nค. ตัวเลือก\nง. ตัวเลือก\n2. คำถามข้อสอง ...'} />
              <div className="actions" style={{ marginTop: 10 }}>
                <button type="button" className="btn" disabled={!paste.trim()} onClick={() => { setErr(''); load(parseExamText(paste)); }}>แยกเป็นข้อ</button>
              </div>
            </>
          )}
          <p className="small muted" style={{ marginTop: 12 }}>
            รูปแบบที่อ่านได้: เลขข้อ <b>1.</b> / <b>1)</b> / <b>ข้อ 1</b> · ตัวเลือก <b>ก.</b> / <b>(ก)</b> / <b>ก)</b> จะอยู่คนละบรรทัดหรือบรรทัดเดียวกันก็ได้
            · ข้อที่ไม่มีตัวเลือกจะเป็นข้อเขียน (อัตนัย) · ถ้าท้ายไฟล์มี "เฉลย" ระบบจะเลือกให้ก่อน แก้ได้
            · PDF ที่สแกนเป็นรูปภาพอ่านไม่ได้ ให้ใช้ "วางข้อความ" แทน
          </p>
          {err && <div className="alert bad small">{err}</div>}
          <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>ปิด</button></div>
        </>
      )}

      {step === 'review' && (
        <>
          <div className="pi-sum">
            <span>พบ <b>{items.length}</b> ข้อ · จะนำเข้า ปรนัย <b>{stats.mc}</b> · อัตนัย <b>{stats.es}</b></span>
            {missing.length > 0
              ? <button type="button" className="pi-miss" onClick={() => jump(missing[0].key)}>ยังไม่เลือกเฉลย {missing.length} ข้อ →</button>
              : <span className="pi-ok">เลือกเฉลยครบแล้ว</span>}
          </div>
          <div className="pi-list" ref={listRef}>
            {items.map((x) => {
              const noAns = x.keep && x.qtype === 'mc' && (x.correct_index === null || x.correct_index === undefined);
              return (
                <div key={x.key} data-k={x.key} className={`pi-q ${x.keep ? '' : 'off'} ${noAns ? 'need' : ''}`}>
                  <div className="pi-head">
                    <b>ข้อ {x.no}</b>
                    <select value={x.qtype} onChange={(e) => upd(x.key, { qtype: e.target.value, choices: e.target.value === 'mc' && !x.choices.length ? ['', '', '', ''] : x.choices, points: e.target.value === 'mc' ? 1 : 5 })}>
                      <option value="mc">ปรนัย</option><option value="essay">อัตนัย</option>
                    </select>
                    <label className="small muted pi-pts">คะแนน <input type="number" min="0.5" step="0.5" value={x.points} onChange={(e) => upd(x.key, { points: e.target.value })} /></label>
                    <span className="spacer" />
                    <label className="small"><input type="checkbox" checked={x.keep} onChange={(e) => upd(x.key, { keep: e.target.checked })} /> นำเข้า</label>
                  </div>
                  {x.warn && x.keep && <div className="small" style={{ color: 'var(--warn, #b45309)' }}>⚠ {x.warn}</div>}
                  <textarea rows={2} value={x.body} onChange={(e) => upd(x.key, { body: e.target.value })} disabled={!x.keep} />
                  {x.qtype === 'mc' ? (
                    <div className="pi-choices">
                      {x.choices.map((c, j) => (
                        <label key={j} className={`pi-c ${x.correct_index === j ? 'on' : ''}`}>
                          <input type="radio" name={`ans-${x.key}`} checked={x.correct_index === j} onChange={() => upd(x.key, { correct_index: j })} disabled={!x.keep} aria-label={`เฉลย ${TH[j]}`} />
                          <span className="pi-l">{TH[j]}</span>
                          <input value={c} onChange={(e) => upd(x.key, { choices: x.choices.map((z, k) => (k === j ? e.target.value : z)) })} disabled={!x.keep} />
                        </label>
                      ))}
                      {x.keep && x.choices.length < 6 && <button type="button" className="btn ghost sm" onClick={() => upd(x.key, { choices: [...x.choices, ''] })}>+ ตัวเลือก</button>}
                      {noAns && <div className="small pi-hint">แตะวงกลมหน้าตัวเลือกที่ถูก เพื่อกำหนดเฉลย</div>}
                    </div>
                  ) : (
                    <input className="pi-guide" placeholder="แนวคำตอบ (ไม่บังคับ) ช่วย HR ตอนตรวจ" value={x.guideline || ''} onChange={(e) => upd(x.key, { guideline: e.target.value })} disabled={!x.keep} />
                  )}
                </div>
              );
            })}
          </div>
          {err && <div className="alert bad small" style={{ marginTop: 10 }}>{err}</div>}
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => { setStep('pick'); setItems([]); }}>เลือกไฟล์ใหม่</button>
            <button type="button" className="btn" disabled={busy || !kept.length} onClick={save}>
              {busy ? 'กำลังบันทึก…' : missing.length ? `เลือกเฉลยให้ครบก่อน (${missing.length})` : `บันทึก ${kept.length} ข้อเข้าคลัง`}
            </button>
          </div>
        </>
      )}

      {step === 'done' && result && (
        <>
          <div className="alert ok">นำเข้าข้อสอบ {result.created} ข้อ เข้าคลัง “{exam.title}” แล้ว</div>
          {result.errors?.length > 0 && <div className="alert warn small">{result.errors.slice(0, 10).join(' · ')}</div>}
          <div className="actions"><button type="button" className="btn" onClick={onClose}>เสร็จแล้ว</button></div>
        </>
      )}
    </Modal>
  );
}
