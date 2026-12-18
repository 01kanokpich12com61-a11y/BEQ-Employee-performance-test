'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, Modal, readSheet } from '@/components/ui';
import { parseExamText } from '@/lib/qparse';
import { cleanQuestion } from '@/lib/qclean';
import { stageName } from '@/lib/stage';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

/** Spreadsheet row -> review item. A row without an answer is kept so HR can pick it here. */
function fromRow(row, i) {
  let r = cleanQuestion(row);
  let noAnswer = false;
  if (r.error && /เฉลย/.test(r.error)) { r = cleanQuestion({ ...row, 'เฉลย': 'ก', answer: undefined, correct_index: 0 }); noAnswer = true; }
  if (r.error) return { no: i + 2, qtype: 'mc', body: String(row['คำถาม'] || row.question || ''), choices: ['', '', '', ''], correct_index: null, points: 1, warn: r.error };
  const d = r.data;
  return { no: i + 2, ...d, choices: d.choices || [], correct_index: noAnswer ? null : d.correct_index, guideline: d.guideline || '', warn: null };
}

/**
 * Import questions from PDFs, Excel/CSV files (several at once) or pasted text: the system splits them into
 * questions, HR checks the text and picks the correct answer for each, then saves into the chosen stage.
 * Pass `exam` to import into that exam, or `exams` to let HR choose the stage.
 */
export default function PdfImport({ exam, exams, onClose }) {
  const choices = exams || (exam ? [exam] : []);
  const [target, setTarget] = useState(exam?.id || choices[0]?.id || '');
  const targetExam = choices.find((x) => String(x.id) === String(target)) || exam;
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

  const load = (qs, src = '') => {
    if (!qs.length) { setErr('ไม่พบข้อสอบในเอกสารนี้ ตรวจว่าแต่ละข้อขึ้นต้นด้วยเลขข้อ เช่น "1." และตัวเลือกขึ้นต้นด้วย ก. ข. ค. ง.'); return; }
    setItems(qs.map((q, i) => ({ ...q, src, key: i, keep: true })));
    setStep('review');
  };

  const readOne = async (file) => {
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/questions/pdf', { method: 'POST', body: fd });
      if (res.status === 401) { location.href = '/?hr=1'; throw new Error('กรุณาเข้าสู่ระบบ'); }
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'อ่านไฟล์ไม่สำเร็จ');
      return j.questions;
    }
    if (/\.(xlsx|xls|csv)$/i.test(file.name)) return (await readSheet(file)).map(fromRow).filter((x) => x.body);
    throw new Error('รองรับเฉพาะ PDF, Excel และ CSV');
  };

  const readFiles = async (list) => {
    const files = [...(list || [])];
    if (!files.length) return;
    setBusy(true); setErr('');
    const all = [];
    const fails = [];
    for (const f of files) {
      try {
        const qs = await readOne(f);
        if (!qs.length) fails.push(`${f.name}: ไม่พบข้อสอบ`);
        all.push(...qs.map((q) => ({ ...q, src: f.name })));
      } catch (e) { fails.push(`${f.name}: ${e.message}`); }
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    if (fails.length) setErr(fails.join(' · '));
    if (all.length) { setItems(all.map((q, i) => ({ ...q, key: i, keep: true }))); setStep('review'); }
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
    if (bad.length) { jump(bad[0].key); return; }
    if (missing.length && !confirm(`บันทึกโดยยังไม่เลือกเฉลย ${missing.length} ข้อ?\n\nข้อที่ยังไม่มีเฉลยจะเก็บไว้ในคลังเป็น "รอเฉลย" และจะยังไม่ถูกสุ่มให้พนักงาน จนกว่าจะกดเลือกเฉลยในหน้าคลังข้อสอบ`)) return;
    setBusy(true); setErr('');
    try {
      const rows = kept.map((x) => x.qtype === 'mc'
        ? (() => {
            // Keep the answer pointing at the same choice after empty choices are dropped.
            const ci = x.correct_index ?? null;
            const before = ci === null ? 0 : x.choices.slice(0, ci).filter((c) => !c.trim()).length;
            return { qtype: 'mc', body: x.body.trim(), choices: x.choices.map((c) => c.trim()).filter(Boolean), correct_index: ci === null ? null : ci - before, points: Number(x.points) || 1 };
          })()
        : { qtype: 'essay', body: x.body.trim(), points: Number(x.points) || 5, guideline: x.guideline || '' });
      const r = await api('/api/admin/questions/import', 'POST', { exam_id: targetExam.id, rows, allow_no_answer: true });
      setResult(r); setStep('done'); router.refresh();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <Modal title="นำเข้าข้อสอบ" onClose={onClose} wide>
      {choices.length > 1 && step !== 'done' && (
        <label className="f pi-target"><span>นำเข้าเข้าด่าน</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {choices.map((x) => <option key={x.id} value={x.id}>{stageName(x.milestone_day)} · {x.title}</option>)}
          </select>
        </label>
      )}
      {step === 'pick' && (
        <>
          <div className="seg" role="tablist">
            <button type="button" className={mode === 'pdf' ? 'on' : ''} onClick={() => setMode('pdf')}>อัปโหลดไฟล์</button>
            <button type="button" className={mode === 'text' ? 'on' : ''} onClick={() => setMode('text')}>วางข้อความ</button>
          </div>
          {mode === 'pdf' ? (
            <label className={`drop ${busy ? 'busy' : ''}`}>
              <input ref={fileRef} type="file" multiple accept="application/pdf,.pdf,.xlsx,.xls,.csv" onChange={(e) => readFiles(e.target.files)} disabled={busy} />
              <b>{busy ? 'กำลังอ่านไฟล์…' : 'เลือกไฟล์ข้อสอบ (เลือกได้หลายไฟล์)'}</b>
              <span className="small muted">PDF, Excel หรือ CSV · ไฟล์ละไม่เกิน 4 MB · ระบบจะแยกเป็นข้อ ๆ แล้วให้คุณเลือกเฉลยก่อนบันทึก</span>
            </label>
          ) : (
            <>
              <textarea className="paste" rows={12} value={paste} onChange={(e) => setPaste(e.target.value)}
                placeholder={'วางข้อสอบที่นี่ เช่น\n1. คำถามข้อแรก\nก. ตัวเลือก\nข. ตัวเลือก\nค. ตัวเลือก\nง. ตัวเลือก\n2. คำถามข้อสอง ...'} />
              <div className="actions" style={{ marginTop: 10 }}>
                <button type="button" className="btn" disabled={!paste.trim()} onClick={() => { setErr(''); load(parseExamText(paste), 'ข้อความที่วาง'); }}>แยกเป็นข้อ</button>
              </div>
            </>
          )}
          <p className="small muted" style={{ marginTop: 12 }}>
            รูปแบบที่อ่านได้: เลขข้อ <b>1.</b> / <b>1)</b> / <b>ข้อ 1</b> · ตัวเลือก <b>ก.</b> / <b>(ก)</b> / <b>ก)</b> จะอยู่คนละบรรทัดหรือบรรทัดเดียวกันก็ได้
            · ข้อที่ไม่มีตัวเลือกจะเป็นข้อเขียน (อัตนัย) · ถ้าท้ายไฟล์มี "เฉลย" ระบบจะเลือกให้ก่อน แก้ได้
            · Excel ใช้คอลัมน์เดียวกับแบบฟอร์มนำเข้า ถ้าไม่มีเฉลยก็เลือกได้ในขั้นถัดไป · PDF ที่สแกนเป็นรูปภาพอ่านไม่ได้ ให้ใช้ "วางข้อความ" แทน
          </p>
          {err && <div className="alert bad small">{err}</div>}
          <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>ปิด</button></div>
        </>
      )}

      {step === 'review' && (
        <>
          <div className="pi-sum">
            <span>พบ <b>{items.length}</b> ข้อ{new Set(items.map((x) => x.src)).size > 1 ? ` จาก ${new Set(items.map((x) => x.src)).size} ไฟล์` : ''} · จะนำเข้า ปรนัย <b>{stats.mc}</b> · อัตนัย <b>{stats.es}</b></span>
            {missing.length > 0
              ? <button type="button" className="pi-miss" onClick={() => jump(missing[0].key)}>ยังไม่เลือกเฉลย {missing.length} ข้อ (เลือกทีหลังได้) →</button>
              : <span className="pi-ok">เลือกเฉลยครบแล้ว</span>}
          </div>
          <div className="pi-list" ref={listRef}>
            {items.map((x, idx) => {
              const noAns = x.keep && x.qtype === 'mc' && (x.correct_index === null || x.correct_index === undefined);
              return (
                <div key={x.key} style={{ display: 'contents' }}>
                {x.src && (idx === 0 || items[idx - 1].src !== x.src) && <div className="pi-file">📄 {x.src}</div>}
                <div data-k={x.key} className={`pi-q ${x.keep ? '' : 'off'} ${noAns ? 'need' : ''}`}>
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
                      {noAns && <div className="small pi-hint">แตะวงกลมหน้าตัวเลือกที่ถูก หรือเว้นไว้แล้วเลือกเฉลยทีหลังในหน้าคลังข้อสอบ</div>}
                    </div>
                  ) : (
                    <input className="pi-guide" placeholder="แนวคำตอบ (ไม่บังคับ) ช่วย HR ตอนตรวจ" value={x.guideline || ''} onChange={(e) => upd(x.key, { guideline: e.target.value })} disabled={!x.keep} />
                  )}
                </div>
                </div>
              );
            })}
          </div>
          {err && <div className="alert bad small" style={{ marginTop: 10 }}>{err}</div>}
          <div className="actions">
            <button type="button" className="btn ghost" onClick={() => { setStep('pick'); setItems([]); setErr(''); }}>เลือกไฟล์ใหม่</button>
            <button type="button" className="btn" disabled={busy || !kept.length} onClick={save}>
              {busy ? 'กำลังบันทึก…' : missing.length ? `บันทึก ${kept.length} ข้อ · เลือกเฉลยทีหลัง ${missing.length} ข้อ` : `บันทึก ${kept.length} ข้อเข้าคลัง`}
            </button>
          </div>
        </>
      )}

      {step === 'done' && result && (
        <>
          <div className="alert ok">นำเข้าข้อสอบ {result.created} ข้อ เข้าคลัง “{targetExam.title}” แล้ว</div>
          {result.pending > 0 && <div className="alert warn small">มี {result.pending} ข้อที่ยังไม่มีเฉลย (ขึ้นป้าย “รอเฉลย”) เข้าไปที่ชุดข้อสอบนี้ เลือกแท็บ <b>รอเฉลย</b> แล้วแตะตัวเลือกที่ถูกได้เลย ข้อเหล่านี้จะยังไม่ถูกสุ่มให้พนักงานจนกว่าจะเลือกเฉลย</div>}
          {result.errors?.length > 0 && <div className="alert warn small">{result.errors.slice(0, 10).join(' · ')}</div>}
          <div className="actions"><button type="button" className="btn" onClick={onClose}>เสร็จแล้ว</button></div>
        </>
      )}
    </Modal>
  );
}
