'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, Modal, readSheet } from '@/components/ui';
import { parseExamText, parseExamLines } from '@/lib/qparse';
import { readDocx, readPdf, xlsxImages, shrinkImage } from '@/lib/docread';
import { cleanQuestion } from '@/lib/qclean';
import { stageName } from '@/lib/stage';
import { parseSelect } from '@/lib/qselect';
import PicIcon from '@/components/PicIcon';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

/** Spreadsheet row -> review item. A row without an answer is kept so HR can pick it here. */
function fromRow(row, i) {
  const pics = row.__pics || {};
  if (pics.choices && Object.keys(pics.choices).length) {
    // picture choices: build the choice list from the ก–ฉ columns with their pictures
    const cs = [];
    ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'].forEach((k, j) => {
      const t = String(row[`ตัวเลือก${k}`] ?? row[`ตัวเลือก ${k}`] ?? row[k] ?? '').trim();
      if (t || pics.choices[j]) cs[j] = pics.choices[j] ? { t, img: pics.choices[j] } : t;
    });
    row = { ...row, choices: cs.filter((c) => c !== undefined) };
  }
  if (pics.media) row = { ...row, media: { img: pics.media } };
  const kind = String(row['ประเภท'] ?? row.type ?? row.qtype ?? '').trim();
  const qtext = String(row['คำถาม'] ?? row.question ?? row['โจทย์'] ?? '').trim();
  if (/^(จับคู่|จับคู่โยงเส้น|โยงเส้น|match|matching)$/i.test(kind)) {
    // pairs in the choice columns: "ปรอท = วัดอุณหภูมิ"
    const pairs = [];
    ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'].forEach((k) => {
      const t = String(row[`ตัวเลือก${k}`] ?? row[`ตัวเลือก ${k}`] ?? row[k] ?? '').trim();
      const m = t.match(/^(.+?)\s*(?:=|→|->|↔|=>)\s*(.+)$/);
      if (m) pairs.push({ l: m[1].trim(), r: m[2].trim() });
    });
    return { no: i + 2, qtype: 'match', body: qtext || 'จับคู่ให้ถูกต้อง', pairs, choices: [], choiceImgs: [], media: pics.media || null, points: Number(row['คะแนน'] ?? row.points) || pairs.length || 1, answerFrom: pairs.length ? 'คู่ในไฟล์ (ระบบสลับฝั่งขวาตอนสอบ)' : '', warn: pairs.length < 2 ? 'ใส่คู่ในช่องตัวเลือก ก–ฉ แบบ "ซ้าย = ขวา" อย่างน้อย 2 คู่' : null };
  }
  if (/^(ขีดเส้นใต้|ขีดเส้นใต้คำ|เลือกคำ|select|underline)$/i.test(kind)) {
    const passage = String(row['ข้อความ'] ?? row.text ?? '').trim() || qtext;
    const ok = (passage.match(/\[\*/g) || []).length;
    return { no: i + 2, qtype: 'select', body: passage === qtext ? 'ขีดเส้นใต้คำหรือข้อความที่ถูกต้อง' : qtext, selText: passage, choices: [], choiceImgs: [], media: pics.media || null, points: Number(row['คะแนน'] ?? row.points) || Math.max(1, ok), answerFrom: ok ? 'คำที่มี * ในวงเล็บ' : '', warn: ok ? null : 'ใส่คำที่ถูกเป็น [*คำ*]' };
  }
  if (/^(วาด|วง|วาด\s*\/\s*วง|วาดบนรูป|วงบนรูป|draw|drawing)$/i.test(kind)) {
    return { no: i + 2, qtype: 'draw', body: qtext, choices: [], choiceImgs: [], media: pics.media || null, points: Number(row['คะแนน'] ?? row.points) || 5, guideline: String(row['แนวคำตอบ'] ?? '').trim(), warn: null };
  }
  let r = cleanQuestion(row);
  let noAnswer = false;
  if (r.error && /เฉลย/.test(r.error)) { r = cleanQuestion({ ...row, 'เฉลย': 'ก', answer: undefined, correct_index: 0 }); noAnswer = true; }
  if (r.error) return { no: i + 2, qtype: 'mc', body: String(row['คำถาม'] || row.question || ''), choices: ['', '', '', ''], correct_index: null, points: 1, warn: r.error };
  const d = r.data;
  const choices = (d.choices || []).map((c) => (typeof c === 'string' ? c : c.t || ''));
  const choiceImgs = (d.choices || []).map((c) => (typeof c === 'string' ? null : c.img || null));
  return { no: i + 2, ...d, choices, choiceImgs, media: d.media?.img || null, correct_index: noAnswer ? null : d.correct_index, answerFrom: noAnswer ? '' : 'คอลัมน์เฉลยใน Excel', guideline: d.guideline || '', warn: null };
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
    const name = file.name.toLowerCase();
    if (/\.pdf$/.test(name) || file.type === 'application/pdf') {
      if (file.size > 25 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 25 MB');
      try {
        const lines = await readPdf(file);
        if (lines.some((l) => l.text && l.text.replace(/\s/g, '').length > 3)) return parseExamLines(lines);
        throw new Error('ไม่พบตัวอักษรในไฟล์ PDF นี้ (อาจเป็นไฟล์สแกนเป็นรูปภาพ) ให้คัดลอกข้อความมาวาง หรือใช้ไฟล์ Word แทน');
      } catch (e) {
        if (/ไม่พบตัวอักษร/.test(e.message)) throw e;
        // the browser could not open it: let the server read the text (pictures are not kept this way)
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/admin/questions/pdf', { method: 'POST', body: fd });
        if (res.status === 401) { location.href = '/?hr=1'; throw new Error('กรุณาเข้าสู่ระบบ'); }
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j.ok) throw new Error(j.error || 'อ่านไฟล์ไม่สำเร็จ');
        return j.questions;
      }
    }
    if (/\.docx$/.test(name)) return parseExamLines(await readDocx(file));
    if (/\.doc$/.test(name)) throw new Error('ไฟล์ .doc แบบเก่า: เปิดใน Word แล้วบันทึกเป็น .docx ก่อน');
    if (/\.(txt|text)$/.test(name)) return parseExamText(await file.text());
    if (/\.(xlsx|xls|csv)$/.test(name)) {
      const rows = await readSheet(file);
      if (/\.xlsx$/.test(name) && rows.length) {
        // pictures placed in cells: the question picture, or the picture of a choice under the ก–ฉ columns
        const heads = Object.keys(rows[0]);
        for (const p of await xlsxImages(file)) {
          const row = rows[p.row - 1];
          if (!row) continue;
          const h = String(heads[p.col] || '');
          const m = h.match(/^(?:ตัวเลือก\s*)?([ก-ฉ])$/) || h.match(/^choice_?([a-f])$/i);
          const pics = (row.__pics ||= { choices: {} });
          if (m) pics.choices['กขคงจฉ'.indexOf(m[1]) >= 0 ? 'กขคงจฉ'.indexOf(m[1]) : 'abcdef'.indexOf(m[1].toLowerCase())] = p.img;
          else if (!pics.media) pics.media = p.img;
        }
      }
      return rows.map(fromRow).filter((x) => x.body || x.media);
    }
    throw new Error('รองรับ PDF, Word (.docx), Excel, CSV และไฟล์ข้อความ (.txt)');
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
  const filledSide = (v) => (typeof v === 'string' ? !!v.trim() : !!(v && (String(v.t || '').trim() || v.img)));
  const bad = kept.filter((x) => (x.qtype === 'mc' || x.qtype === 'essay' || x.qtype === 'draw' ? !x.body.trim() && !x.media : false)
    || (x.qtype === 'mc' && x.choices.filter((c, j) => String(c || '').trim() || x.choiceImgs?.[j]).length < 2)
    || (x.qtype === 'match' && (x.pairs || []).filter((p) => filledSide(p.l) && filledSide(p.r)).length < 2)
    || (x.qtype === 'select' && !parseSelect(x.selText || '').some((g) => g.ok)));
  const stats = useMemo(() => ({
    mc: kept.filter((x) => x.qtype === 'mc').length,
    es: kept.filter((x) => x.qtype !== 'mc').length,
    kinds: ['match', 'select', 'essay', 'draw'].map((t) => [t, kept.filter((x) => x.qtype === t).length]).filter(([, n]) => n),
  }), [kept]);

  const jump = (key) => listRef.current?.querySelector(`[data-k="${key}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const save = async () => {
    if (bad.length) { jump(bad[0].key); return; }
    if (missing.length && !confirm(`บันทึกโดยยังไม่เลือกเฉลย ${missing.length} ข้อ?\n\nข้อที่ยังไม่มีเฉลยจะเก็บไว้ในคลังเป็น "รอเฉลย" พนักงานสอบได้ตามปกติ คะแนนจะรอจนกว่าจะเลือกเฉลยในหน้าคลังข้อสอบ แล้วระบบคิดคะแนนให้อัตโนมัติ`)) return;
    setBusy(true); setErr('');
    try {
      const rows = kept.map((x) => {
        const media = x.media ? { img: x.media } : null;
        if (x.qtype === 'match') return { qtype: 'match', body: x.body.trim() || 'จับคู่ให้ถูกต้อง', points: Number(x.points) || 1, media, extra: { pairs: (x.pairs || []).map((p) => ({ l: p.l, r: p.r })) } };
        if (x.qtype === 'select') return { qtype: 'select', body: x.body.trim() || 'ขีดเส้นใต้คำหรือข้อความที่ถูกต้อง', points: Number(x.points) || 1, media, extra: { text: x.selText || '' } };
        if (x.qtype === 'draw') return { qtype: 'draw', body: x.body.trim(), points: Number(x.points) || 5, guideline: x.guideline || '', media };
        if (x.qtype !== 'mc') return { qtype: 'essay', body: x.body.trim(), points: Number(x.points) || 5, guideline: x.guideline || '', media };
        // Keep the answer pointing at the same choice after empty choices are dropped.
        const all = x.choices.map((c, j) => ({ t: String(c || '').trim(), img: x.choiceImgs?.[j] || null }));
        const ci = x.correct_index ?? null;
        const before = ci === null ? 0 : all.slice(0, ci).filter((c) => !c.t && !c.img).length;
        const choices = all.filter((c) => c.t || c.img).map((c) => (c.img ? c : c.t));
        return { qtype: 'mc', body: x.body.trim() || '(ดูรูป)', choices, correct_index: ci === null ? null : ci - before, points: Number(x.points) || 1, media };
      });
      // send in parts so pictures never push one request past the size limit
      const parts = []; let cur = []; let size = 0;
      for (const r of rows) { const n = JSON.stringify(r).length; if (cur.length && size + n > 3_000_000) { parts.push(cur); cur = []; size = 0; } cur.push(r); size += n; }
      if (cur.length) parts.push(cur);
      const r = { created: 0, pending: 0, errors: [] };
      for (const part of parts) {
        const one = await api('/api/admin/questions/import', 'POST', { exam_id: targetExam.id, rows: part, allow_no_answer: true });
        r.created += one.created || 0; r.pending += one.pending || 0; r.errors.push(...(one.errors || []));
      }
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
              <input ref={fileRef} type="file" multiple accept="application/pdf,.pdf,.docx,.xlsx,.xls,.csv,.txt" onChange={(e) => readFiles(e.target.files)} disabled={busy} />
              <b>{busy ? 'กำลังอ่านไฟล์…' : 'เลือกไฟล์ข้อสอบ (เลือกได้หลายไฟล์)'}</b>
              <span className="small muted">Word (.docx), PDF, Excel หรือ CSV · ดึงรูปภาพและเฉลยในไฟล์มาให้ด้วย · ตรวจและแก้ได้ก่อนบันทึก</span>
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
            รูปแบบที่อ่านได้: เลขข้อ <b>1.</b> / <b>1)</b> / <b>ข้อ 1</b> (รวมเลขอัตโนมัติของ Word) · ตัวเลือก <b>ก.</b> / <b>(ก)</b> / <b>ก)</b> / <b>a.</b> คนละบรรทัดหรือบรรทัดเดียวกันก็ได้
            · <b>รูปภาพ</b>: รูปใต้คำถามเป็นรูปประกอบคำถาม รูปที่อยู่ข้างตัวเลือกเป็นตัวเลือกรูปภาพ · ข้อที่ไม่มีตัวเลือกเป็นข้อเขียน
            · <b>เฉลย</b> ระบบหาให้จาก: ตารางเฉลยท้ายไฟล์ ("เฉลย 1. ข 2. ค"), บรรทัด "เฉลย ข" / "ตอบ ค" ใต้ข้อ, เครื่องหมาย * ✓ (ถูก) ที่ตัวเลือก, หรือตัวเลือกเดียวที่ทำตัวหนา / ขีดเส้นใต้ / ไฮไลต์ / ตัวแดง (Word) · ข้อเขียนที่มี "แนวคำตอบ:" จะได้แนวคำตอบด้วย
            · <b>จับคู่โยงเส้น</b>: บรรทัด "ปรอท = วัดอุณหภูมิ" (หรือ → ↔) หรือตาราง 2 คอลัมน์ใต้ข้อ · <b>ขีดเส้นใต้คำ</b>: คำให้เลือกอยู่ใน [ ] คำที่ถูกเป็น [*คำ*] หรือทำตัวหนา / ขีดเส้นใต้ในวงเล็บ · <b>วาด / วงบนรูป</b>: ข้อที่มีรูปและมีคำว่า "วาด" หรือ "วง" ในคำถาม
            · Excel ใช้คอลัมน์เดียวกับแบบฟอร์มนำเข้า ประเภทใส่ ปรนัย / อัตนัย / จับคู่ / ขีดเส้นใต้ / วาด (จับคู่ใส่ "ซ้าย = ขวา" ในช่องตัวเลือก ก–ฉ) วางรูปในช่องคำถามหรือช่องตัวเลือกได้ · PDF ที่สแกนเป็นรูปทั้งหน้าอ่านตัวอักษรไม่ได้
          </p>
          {err && <div className="alert bad small">{err}</div>}
          <div className="actions"><button type="button" className="btn ghost" onClick={onClose}>ปิด</button></div>
        </>
      )}

      {step === 'review' && (
        <>
          <div className="pi-sum">
            <span>พบ <b>{items.length}</b> ข้อ{new Set(items.map((x) => x.src)).size > 1 ? ` จาก ${new Set(items.map((x) => x.src)).size} ไฟล์` : ''} · จะนำเข้า ปรนัย <b>{stats.mc}</b> {stats.kinds.map(([t, n]) => <span key={t}> · {{ match: 'จับคู่', select: 'ขีดเส้นใต้', essay: 'อัตนัย', draw: 'วาด/วง' }[t]} <b>{n}</b></span>)}</span>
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
                    <select value={x.qtype} onChange={(e) => { const t = e.target.value; upd(x.key, {
                      qtype: t,
                      choices: t === 'mc' && !x.choices.length ? ['', '', '', ''] : x.choices,
                      pairs: t === 'match' && !(x.pairs || []).length ? [{ l: '', r: '' }, { l: '', r: '' }] : x.pairs,
                      selText: t === 'select' && !x.selText ? x.body : x.selText,
                      points: t === 'mc' ? 1 : t === 'match' ? Math.max(2, (x.pairs || []).length) : t === 'select' ? 1 : 5 }); }}>
                      <option value="mc">ปรนัย</option><option value="match">จับคู่โยงเส้น</option><option value="select">ขีดเส้นใต้คำ</option><option value="essay">อัตนัย</option><option value="draw">วาด / วงบนรูป</option>
                    </select>
                    <label className="small muted pi-pts">คะแนน <input type="number" min="0.5" step="0.5" value={x.points} onChange={(e) => upd(x.key, { points: e.target.value })} /></label>
                    <span className="spacer" />
                    <label className="small"><input type="checkbox" checked={x.keep} onChange={(e) => upd(x.key, { keep: e.target.checked })} /> นำเข้า</label>
                  </div>
                  {x.warn && x.keep && <div className="small" style={{ color: 'var(--warn, #b45309)' }}>⚠ {x.warn}</div>}
                  <textarea rows={2} value={x.body} onChange={(e) => upd(x.key, { body: e.target.value })} disabled={!x.keep} />
                  {x.keep && <ImgPick img={x.media} label="รูปประกอบคำถาม" onChange={(img) => upd(x.key, { media: img })} />}
                  {x.answerFrom && x.keep && x.correct_index !== null && x.correct_index !== undefined && <div className="small pi-from">✓ เฉลยจากไฟล์ ({x.answerFrom}) ตรวจอีกครั้งได้</div>}
                  {x.qtype === 'mc' ? (
                    <div className="pi-choices">
                      {x.choices.map((c, j) => (
                        <div key={j} className={`pi-c ${x.correct_index === j ? 'on' : ''}`}>
                          <input type="radio" name={`ans-${x.key}`} checked={x.correct_index === j} onChange={() => upd(x.key, { correct_index: j })} disabled={!x.keep} aria-label={`เฉลย ${TH[j]}`} />
                          <span className="pi-l" onClick={() => x.keep && upd(x.key, { correct_index: j })}>{TH[j]}</span>
                          <input value={c} placeholder={x.choiceImgs?.[j] ? '(รูป)' : ''} onChange={(e) => upd(x.key, { choices: x.choices.map((z, k) => (k === j ? e.target.value : z)) })} disabled={!x.keep} />
                          {x.keep && <ImgPick small img={x.choiceImgs?.[j]} label="รูป" onChange={(img) => { const ci = [...(x.choiceImgs || x.choices.map(() => null))]; ci[j] = img; upd(x.key, { choiceImgs: ci }); }} />}
                        </div>
                      ))}
                      {x.keep && x.choices.length < 6 && <button type="button" className="btn ghost sm" onClick={() => upd(x.key, { choices: [...x.choices, ''] })}>+ ตัวเลือก</button>}
                      {noAns && <div className="small pi-hint">แตะวงกลมหน้าตัวเลือกที่ถูก หรือเว้นไว้แล้วเลือกเฉลยทีหลังในหน้าคลังข้อสอบ</div>}
                    </div>
                  ) : x.qtype === 'match' ? (
                    <div className="pi-pairs">
                      {(x.pairs || []).map((p, j) => {
                        const side = (k) => (typeof p[k] === 'string' ? { t: p[k], img: null } : { t: p[k]?.t || '', img: p[k]?.img || null });
                        const set = (k, v) => upd(x.key, { pairs: x.pairs.map((z, n) => (n === j ? { ...z, [k]: v.img ? v : v.t } : z)) });
                        return (
                          <div key={j} className="pi-pair">
                            <span className="pi-l">{j + 1}</span>
                            <input value={side('l').t} placeholder="ฝั่งซ้าย" onChange={(e) => set('l', { ...side('l'), t: e.target.value })} disabled={!x.keep} />
                            {x.keep && <ImgPick small img={side('l').img} label="รูป" onChange={(img) => set('l', { ...side('l'), img })} />}
                            <span className="pi-arrow">↔</span>
                            <input value={side('r').t} placeholder="คู่ที่ถูก (ฝั่งขวา)" onChange={(e) => set('r', { ...side('r'), t: e.target.value })} disabled={!x.keep} />
                            {x.keep && <ImgPick small img={side('r').img} label="รูป" onChange={(img) => set('r', { ...side('r'), img })} />}
                            {x.keep && <button type="button" className="pic-x pi-del" title="ลบคู่นี้" onClick={() => upd(x.key, { pairs: x.pairs.filter((_, n) => n !== j) })}>×</button>}
                          </div>
                        );
                      })}
                      {x.keep && (x.pairs || []).length < 10 && <button type="button" className="btn ghost sm" onClick={() => upd(x.key, { pairs: [...(x.pairs || []), { l: '', r: '' }] })}>+ คู่</button>}
                      <div className="small muted">ใส่คู่ที่ถูกต้อง ระบบสลับลำดับฝั่งขวาตอนสอบเอง</div>
                    </div>
                  ) : x.qtype === 'select' ? (
                    <div>
                      <textarea rows={3} value={x.selText || ''} onChange={(e) => upd(x.key, { selText: e.target.value })} disabled={!x.keep} placeholder="ข้อความ: คำให้เลือกอยู่ใน [ ] คำที่ถูกใส่ [*คำ*]" />
                      <div className="pi-sel">{parseSelect(x.selText || '').map((sg, k) => (sg.sel ? <span key={k} className={sg.ok ? 'ok' : 'opt'}>{sg.t}</span> : <span key={k}>{sg.t}</span>))}</div>
                      <div className="small muted">คำในวงเล็บ [ ] คือคำให้เลือก · คำที่ถูกเขียนเป็น [*คำ*] (แสดงเป็นสีเขียวขีดเส้นใต้)</div>
                    </div>
                  ) : x.qtype === 'draw' ? (
                    <div className="small muted">{x.media ? 'พนักงานวาด / วงทับบนรูปด้านบน · ผู้ตรวจให้คะแนน' : 'ไม่มีรูป: พนักงานจะวาดบนกระดาษเปล่า (ใส่รูปด้านบนได้)'}</div>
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
          {result.pending > 0 && <div className="alert warn small">มี {result.pending} ข้อที่ยังไม่มีเฉลย (ขึ้นป้าย “รอเฉลย”) เข้าไปที่ชุดข้อสอบนี้ เลือกแท็บ <b>รอเฉลย</b> แล้วแตะตัวเลือกที่ถูกได้เลย พนักงานสอบได้เลย คะแนนของข้อเหล่านี้จะรอจนเลือกเฉลย แล้วระบบคิดคะแนนให้อัตโนมัติ</div>}
          {result.errors?.length > 0 && <div className="alert warn small">{result.errors.slice(0, 10).join(' · ')}</div>}
          <div className="actions"><button type="button" className="btn" onClick={onClose}>เสร็จแล้ว</button></div>
        </>
      )}
    </Modal>
  );
}

/** A picture of the question or of a choice: shown small, with change / remove. */
function ImgPick({ img, onChange, label, small }) {
  const [busy, setBusy] = useState(false);
  const pick = async (f) => { if (!f) return; setBusy(true); const u = await shrinkImage(f, f.type); setBusy(false); if (u) onChange(u); else alert('เปิดรูปนี้ไม่ได้ ใช้ไฟล์ PNG หรือ JPG'); };
  return (
    <span className={`pi-img ${small ? 'sm' : ''}`}>
      {img && <span className="imgpick-has"><img src={img} alt={label} /><button type="button" className="pic-x" title="ลบรูป" aria-label="ลบรูป" onClick={(e) => { e.preventDefault(); onChange(null); }}>×</button></span>}
      <label className={`pic-btn ${small ? 'icon' : ''}`} title={img ? 'เปลี่ยนรูป' : `ใส่${label}`}>
        <input type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        {busy ? <span className="pic-busy" /> : <PicIcon size={small ? 20 : 18} plus={!img} />}
        {!small && <span>{img ? 'เปลี่ยนรูป' : `ใส่${label}`}</span>}
      </label>
    </span>
  );
}
