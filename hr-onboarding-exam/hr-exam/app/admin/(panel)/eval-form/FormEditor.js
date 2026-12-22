'use client';
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/700.css';
import '../../print/eval/[id]/print.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/components/ui';
import FormBox, { boxStyle } from '@/components/FormBox';
import { FORM_FIELDS, FORM_GROUPS, FIELD_BY_KEY, SAMPLE_VALUES, STEP_KEYS, defaultBox } from '@/lib/evalForm';
import { autoPlace } from '@/lib/formAuto';

const MAX_BYTES = 4_000_000; // Vercel accepts request bodies up to ~4.5 MB

/** The words printed on each page with their positions (pt), for placing boxes automatically. */
async function pdfText(pdf) {
  const out = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    out.push({ w: vp.width, h: vp.height, items: tc.items.filter((it) => it.str).map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]) })) });
  }
  return out;
}

async function openPdf(file) {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  if (pdf.numPages > 8) throw new Error('ไฟล์มีมากกว่า 8 หน้า');
  return pdf;
}

/** Turn every page of a PDF into an image in the browser (keeps the server small and the print identical). */
async function pdfToPages(pdf) {
  for (const scale of [2.5, 2, 1.6]) {
    const pages = [];
    let bytes = 0;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport: vp }).promise;
      let data = canvas.toDataURL('image/png');
      if (data.length > 700_000) data = canvas.toDataURL('image/jpeg', 0.9);
      bytes += data.length;
      pages.push({ w: base.width, h: base.height, data });
    }
    if (bytes < MAX_BYTES) return pages;
  }
  throw new Error('ไฟล์ใหญ่เกินไป ลองบันทึก PDF ใหม่ให้ขนาดเล็กลง');
}

export default function FormEditor({ initial }) {
  const [form, setForm] = useState(initial);
  const [fields, setFields] = useState(initial?.fields || []);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState(FORM_GROUPS[0]);
  const paperRef = useRef(null);
  const fileRef = useRef(null);
  const autoRef = useRef(null);

  const placed = useMemo(() => Object.fromEntries(fields.map((f) => [f.key, f])), [fields]);
  const cur = sel ? placed[sel] : null;

  const change = useCallback((key, patch) => {
    setFields((all) => all.map((f) => (f.key === key ? { ...f, ...patch } : f)));
    setDirty(true); setMsg(null);
  }, []);

  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Arrow keys nudge the selected box (Shift = bigger steps); Delete removes it.
  useEffect(() => {
    if (!cur) return;
    const onKey = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const step = e.shiftKey ? 0.01 : 0.001;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d) { e.preventDefault(); change(cur.key, { x: Math.max(0, cur.x + d[0]), y: Math.max(0, cur.y + d[1]) }); }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(cur.key); }
      if (e.key === 'Escape') setSel(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function remove(key) {
    setFields((all) => all.filter((f) => f.key !== key));
    setSel(null); setDirty(true);
  }

  function add(def) {
    if (placed[def.key]) { setPage(placed[def.key].page); setSel(def.key); return; }
    const b = defaultBox(def);
    setFields((all) => [...all, { key: def.key, page, x: 0.4, y: 0.42, ...b }]);
    setSel(def.key); setDirty(true); setMsg(null);
  }

  // Drag to move, or drag the corner handle to resize.
  function startDrag(e, key, mode) {
    e.preventDefault(); e.stopPropagation();
    setSel(key);
    const rect = paperRef.current.getBoundingClientRect();
    const f0 = placed[key];
    const sx = e.clientX, sy = e.clientY;
    const move = (ev) => {
      const dx = (ev.clientX - sx) / rect.width, dy = (ev.clientY - sy) / rect.height;
      if (mode === 'move') change(key, { x: Math.min(1 - f0.w, Math.max(0, f0.x + dx)), y: Math.min(1 - f0.h, Math.max(0, f0.y + dy)) });
      else change(key, { w: Math.max(0.008, Math.min(1 - f0.x, f0.w + dx)), h: Math.max(0.008, Math.min(1 - f0.y, f0.h + dy)) });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  async function upload(file) {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { setMsg({ ok: false, t: 'เลือกไฟล์ PDF' }); return; }
    if (form && !confirm('แทนที่แบบฟอร์มเดิมด้วยไฟล์ใหม่? ช่องที่วางไว้จะยังอยู่ตำแหน่งเดิม')) return;
    setBusy('upload'); setMsg(null);
    try {
      const pdf = await openPdf(file);
      const pages = await pdfToPages(pdf);
      const text = await pdfText(pdf);
      await api('/api/admin/eval-form', 'POST', { file_name: file.name, pages });
      const r = await api('/api/admin/eval-form', 'GET');
      setForm(r.form); setPage(0); setSel(null);
      const auto = autoPlace(text);
      if (!auto.scanned && auto.fields.length && (!r.form.fields.length || confirm(`ระบบหาตำแหน่งช่องบนแบบฟอร์มใหม่ได้ ${auto.fields.length} ช่อง ใช้ตำแหน่งใหม่นี้แทนของเดิมไหม?`))) {
        await applyAuto(auto, `อัปโหลด ${file.name} แล้ว (${pages.length} หน้า)`);
      } else {
        setFields(r.form.fields); setDirty(false);
        setMsg({ ok: true, t: auto.scanned
          ? `อัปโหลด ${file.name} แล้ว ไฟล์นี้เป็นภาพสแกน ระบบอ่านคำบนฟอร์มไม่ได้ จึงวางช่องให้อัตโนมัติไม่ได้ (ใช้ไฟล์ PDF ที่บันทึกจาก Word หรือ Excel จะวางให้อัตโนมัติ) หรือเลือกข้อมูลทางขวาแล้วลากไปวางเอง`
          : `อัปโหลด ${file.name} แล้ว (${pages.length} หน้า)` });
      }
    } catch (e) { setMsg({ ok: false, t: e.message || 'อัปโหลดไม่สำเร็จ' }); }
    setBusy('');
    if (fileRef.current) fileRef.current.value = '';
  }

  /** Save boxes found automatically and tell HR what still needs a hand. */
  async function applyAuto(auto, prefix) {
    const r = await api('/api/admin/eval-form', 'PUT', { fields: auto.fields });
    setFields(auto.fields); setDirty(false); setSel(null);
    const missing = FORM_FIELDS.filter((f) => !auto.fields.some((a) => a.key === f.key)).map((f) => f.label);
    setMsg({ ok: true, t: `${prefix} · ระบบวางช่องให้อัตโนมัติ ${r.count} ช่องและบันทึกแล้ว ลองกด "พิมพ์ตัวอย่าง" ดูได้เลย ถ้าช่องไหนเหลื่อม ลากขยับได้${missing.length ? ` · หาไม่เจอบนฟอร์ม: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? ` และอีก ${missing.length - 6}` : ''} (ไม่ได้ใช้ก็ข้ามได้ หรือกดวางเองทางขวา)` : ''}` });
  }

  /** Read the words of the same PDF again and place every box automatically (images stay as they are). */
  async function autoFromFile(file) {
    if (!file) return;
    if (autoRef.current) autoRef.current.value = '';
    setBusy('auto'); setMsg(null);
    try {
      const pdf = await openPdf(file);
      if (pdf.numPages !== form.pages.length) throw new Error(`ไฟล์นี้มี ${pdf.numPages} หน้า แต่แบบฟอร์มที่อัปโหลดไว้มี ${form.pages.length} หน้า เลือกไฟล์เดียวกับที่อัปโหลด`);
      const auto = autoPlace(await pdfText(pdf));
      if (auto.scanned) throw new Error('ไฟล์นี้เป็นภาพสแกน ระบบอ่านคำบนฟอร์มไม่ได้ ใช้ไฟล์ PDF ที่บันทึกจาก Word หรือ Excel แทน');
      if (!auto.fields.length) throw new Error('ไม่พบคำบนฟอร์มที่ตรงกับช่องข้อมูล วางช่องเองทางขวาได้');
      if (fields.length && !confirm(`วางช่องใหม่อัตโนมัติ ${auto.fields.length} ช่อง แทนตำแหน่งเดิมทั้งหมด?`)) { setBusy(''); return; }
      await applyAuto(auto, 'อ่านแบบฟอร์มแล้ว');
    } catch (e) { setMsg({ ok: false, t: e.message || 'วางอัตโนมัติไม่สำเร็จ' }); }
    setBusy('');
  }

  async function save() {
    setBusy('save'); setMsg(null);
    try {
      const r = await api('/api/admin/eval-form', 'PUT', { fields });
      setDirty(false); setMsg({ ok: true, t: `บันทึกตำแหน่งแล้ว ${r.count} ช่อง ตอนพิมพ์แบบประเมินจะใช้แบบฟอร์มนี้` });
    } catch (e) { setMsg({ ok: false, t: e.message }); }
    setBusy('');
  }

  async function removeForm() {
    if (!confirm('ลบแบบฟอร์ม PDF และตำแหน่งช่องทั้งหมด? ตอนพิมพ์จะกลับไปใช้แบบฟอร์มของระบบ')) return;
    setBusy('del');
    try { await api('/api/admin/eval-form', 'DELETE'); setForm(null); setFields([]); setSel(null); setDirty(false); setMsg({ ok: true, t: 'ลบแบบฟอร์มแล้ว' }); }
    catch (e) { setMsg({ ok: false, t: e.message }); }
    setBusy('');
  }

  const pick = (
    <>
      <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => upload(e.target.files?.[0])} />
      <input ref={autoRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => autoFromFile(e.target.files?.[0])} />
    </>
  );

  if (!form) {
    return (
      <>
        <div className="topbar"><h1>แบบฟอร์มประเมิน</h1></div>
        {msg && <div className={`alert ${msg.ok ? 'ok' : 'bad'}`}>{msg.t}</div>}
        <div className="card fe-empty">
          <h2>อัปโหลดแบบประเมินทดลองงานของบริษัท</h2>
          <p className="muted">ใช้ไฟล์ PDF ฉบับเปล่าที่ยังไม่ได้กรอก ระบบจะอ่านคำบนฟอร์ม (เช่น ชื่อ-นามสกุล ตำแหน่ง ข้อ 1–10 ความเห็นสำหรับพนักงาน) แล้ววางช่องข้อมูลให้อัตโนมัติ เวลาพิมพ์ ระบบจะเติมชื่อ คะแนน และความเห็นลงบนแบบฟอร์มของบริษัทให้ตรงตำแหน่ง</p>
          <button className="btn" disabled={!!busy} onClick={() => fileRef.current?.click()}>{busy === 'upload' ? 'กำลังอ่านไฟล์…' : 'เลือกไฟล์ PDF'}</button>
          {pick}
          <p className="small muted" style={{ marginBottom: 0 }}>ถ้ายังไม่อัปโหลด ระบบจะใช้แบบฟอร์มที่ทำไว้ให้ (หน้าตาเหมือนแบบประเมินกระดาษเดิม)</p>
        </div>
      </>
    );
  }

  const p = form.pages[page] || form.pages[0];
  const onPage = fields.filter((f) => f.page === page);

  return (
    <>
      <div className="topbar">
        <h1>แบบฟอร์มประเมิน</h1>
        <span className="muted small">{form.file_name} · {form.pages.length} หน้า</span>
        <div className="spacer" />
        <button className="btn ghost" disabled={!!busy} onClick={() => autoRef.current?.click()} title="เลือกไฟล์ PDF เดียวกับที่อัปโหลด ระบบจะอ่านคำบนฟอร์มแล้ววางทุกช่องให้">{busy === 'auto' ? 'กำลังวางช่อง…' : 'วางช่องอัตโนมัติ'}</button>
        <a className="btn ghost" href="/admin/print/eval/sample?form=upload" target="_blank" rel="noreferrer">พิมพ์ตัวอย่าง</a>
        <button className="btn ghost" disabled={!!busy} onClick={() => fileRef.current?.click()}>{busy === 'upload' ? 'กำลังอ่านไฟล์…' : 'เปลี่ยนไฟล์'}</button>
        <button className="btn ghost danger" disabled={!!busy} onClick={removeForm}>ลบแบบฟอร์ม</button>
        <button className="btn" disabled={!!busy || !dirty} onClick={save}>{busy === 'save' ? 'กำลังบันทึก…' : dirty ? 'บันทึกตำแหน่ง' : 'บันทึกแล้ว'}</button>
        {pick}
      </div>
      {msg && <div className={`alert ${msg.ok ? 'ok' : 'bad'}`}>{msg.t}</div>}

      <div className="fe-wrap">
        <div className="fe-stage">
          {form.pages.length > 1 && (
            <div className="ev-tabs">
              {form.pages.map((_, i) => (
                <button key={i} type="button" className={`ev-tab${i === page ? ' on' : ''}`} onClick={() => { setPage(i); setSel(null); }}>
                  หน้า {i + 1}<span className="muted small">{fields.filter((f) => f.page === i).length} ช่อง</span>
                </button>
              ))}
            </div>
          )}
          <div ref={paperRef} className="ff-page fe-paper" style={{ aspectRatio: `${p.w} / ${p.h}`, '--fe-scale': 1 }} onPointerDown={() => setSel(null)}>
            <img src={`/api/admin/eval-form/page/${page}?v=${form.v}`} alt={`แบบฟอร์มหน้า ${page + 1}`} draggable={false} />
            <PaperScale p={p} paperRef={paperRef}>
              {onPage.map((f) => (
                <div key={f.key} className={`ff-box fe-box${sel === f.key ? ' on' : ''}`} style={boxStyle(f)}
                  title={FIELD_BY_KEY[f.key]?.label} onPointerDown={(e) => startDrag(e, f.key, 'move')}>
                  <FormBox f={f} value={SAMPLE_VALUES[f.key]} />
                  <span className="fe-tag">{FIELD_BY_KEY[f.key]?.label}</span>
                  <span className="fe-handle" onPointerDown={(e) => startDrag(e, f.key, 'size')} />
                </div>
              ))}
              {onPage.filter((f) => f.step).flatMap((f) => [1, 2, 3, 4].map((k) => (
                <div key={`${f.key}-g${k}`} className="ff-box fe-ghost" style={boxStyle({ ...f, y: f.y + f.step * k })} aria-hidden="true" />
              )))}
            </PaperScale>
          </div>
          <p className="small muted">ลากกล่องเพื่อย้าย ลากมุมขวาล่างเพื่อปรับขนาด กดลูกศรบนแป้นพิมพ์เพื่อขยับทีละนิด (กด Shift ค้างไว้ขยับทีละมาก) ข้อความในกล่องเป็นตัวอย่าง ตอนพิมพ์จะเป็นข้อมูลจริง</p>
        </div>

        <aside className="fe-side">
          {cur && (
            <div className="card fe-props">
              <b>{FIELD_BY_KEY[cur.key]?.label}</b>
              <div className="fe-row"><span>ขนาดตัวอักษร</span>
                <button type="button" onClick={() => change(cur.key, { size: Math.max(5, cur.size - 0.5) })}>−</button>
                <b>{cur.size}</b>
                <button type="button" onClick={() => change(cur.key, { size: Math.min(30, cur.size + 0.5) })}>+</button>
              </div>
              {FIELD_BY_KEY[cur.key]?.kind === 'multi' && (
                <div className="fe-row"><span>ระยะบรรทัด</span>
                  <button type="button" onClick={() => change(cur.key, { lh: Math.max(0.8, +(cur.lh - 0.05).toFixed(2)) })}>−</button>
                  <b>{cur.lh.toFixed(2)}</b>
                  <button type="button" onClick={() => change(cur.key, { lh: Math.min(4, +(cur.lh + 0.05).toFixed(2)) })}>+</button>
                </div>
              )}
              {['text', 'multi'].includes(FIELD_BY_KEY[cur.key]?.kind) && (
                <div className="fe-row"><span>จัดข้อความ</span>
                  {[['left', 'ชิดซ้าย'], ['center', 'กลาง']].map(([a, l]) => (
                    <button key={a} type="button" className={cur.align === a ? 'on' : ''} onClick={() => change(cur.key, { align: a })}>{l}</button>
                  ))}
                </div>
              )}
              {STEP_KEYS.has(cur.key) && (
                <div className="fe-row"><span>ระยะห่างแถว (รอบถัดไป)</span>
                  <button type="button" onClick={() => change(cur.key, { step: Math.max(0, +((cur.step || 0) - 0.001).toFixed(4)) })}>−</button>
                  <b>{((cur.step || 0) * 1000).toFixed(0)}</b>
                  <button type="button" onClick={() => change(cur.key, { step: +((cur.step || 0) + 0.001).toFixed(4) })}>+</button>
                </div>
              )}
              {STEP_KEYS.has(cur.key) && <p className="small muted" style={{ margin: 0 }}>วางกล่องที่แถวรอบแรก (7 วัน) กรอบเส้นประคือแถวของรอบ 30, 60, 90, 119 วัน ปรับให้ตรงเส้นตาราง ตอนพิมพ์ระบบจะเลือกแถวตามรอบที่พิมพ์</p>}
              {FIELD_BY_KEY[cur.key]?.kind === 'rating' && <p className="small muted" style={{ margin: 0 }}>วางให้กล่องคลุมช่อง 5 4 3 2 1 ของข้อนี้พอดี ระบบจะติ๊ก ✓ ในช่องคะแนนที่ได้</p>}
              {FIELD_BY_KEY[cur.key]?.kind === 'multi' && <p className="small muted" style={{ margin: 0 }}>ปรับระยะบรรทัดให้ตัวหนังสือวางบนเส้นประของแบบฟอร์มพอดี</p>}
              <button type="button" className="btn ghost danger sm" onClick={() => remove(cur.key)}>นำช่องนี้ออก</button>
            </div>
          )}
          <div className="card fe-list">
            <b>ข้อมูลที่วางได้</b>
            <p className="small muted" style={{ margin: '2px 0 8px' }}>กดเพื่อวางลงบนหน้าที่เปิดอยู่ ✓ คือวางแล้ว ช่องที่ไม่วาง จะเว้นไว้ให้เขียนด้วยมือ</p>
            {FORM_GROUPS.map((g) => {
              const items = FORM_FIELDS.filter((f) => f.group === g);
              const n = items.filter((f) => placed[f.key]).length;
              return (
                <div key={g} className="fe-group">
                  <button type="button" className="fe-gh" onClick={() => setOpen(open === g ? null : g)} aria-expanded={open === g}>
                    <span>{g}</span><span className="muted small">{n}/{items.length}</span>
                  </button>
                  {open === g && items.map((f) => (
                    <button key={f.key} type="button" className={`fe-item${placed[f.key] ? ' done' : ''}${sel === f.key ? ' on' : ''}`} onClick={() => add(f)}>
                      <span className="fe-mark">{placed[f.key] ? '✓' : '+'}</span>
                      <span>{f.label}{placed[f.key] && placed[f.key].page !== page ? <em> (หน้า {placed[f.key].page + 1})</em> : null}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </>
  );
}

/** Font sizes are in pt for paper; scale the boxes layer so text on screen matches how it will print. */
function PaperScale({ p, paperRef, children }) {
  const [k, setK] = useState(1);
  useEffect(() => {
    const el = paperRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setK(el.clientWidth / (p.w * (96 / 72))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.w, paperRef]);
  return (
    <div className="fe-layer" style={{ width: `${p.w}pt`, height: `${p.h}pt`, transform: `scale(${k})` }}>{children}</div>
  );
}
