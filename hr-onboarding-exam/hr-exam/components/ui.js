'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export async function api(url, method = 'POST', data) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  let j = {};
  try { j = await res.json(); } catch {}
  if (res.status === 401 && url.startsWith('/api/admin')) {
    window.location.href = '/?hr=1';
  }
  if (!res.ok || j.ok === false) throw new Error(j.error || `เกิดข้อผิดพลาด (${res.status})`);
  return j;
}

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { maxWidth: typeof wide === 'number' ? wide : 860 } : undefined} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** Button that calls an API action, optionally confirming first, then refreshes the page. */
export function ActionButton({ url, method = 'POST', data, confirm: confirmText, className = 'btn ghost sm', children, done, onDone }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={async () => {
        if (confirmText && !window.confirm(confirmText)) return;
        setBusy(true);
        try {
          const r = await api(url, method, data);
          if (done) alert(done);
          onDone?.(r);
          router.refresh();
        } catch (e) {
          alert(e.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? 'กำลังทำ…' : children}
    </button>
  );
}

export function CopyButton({ text, label = 'คัดลอกลิงก์', className = 'btn ghost sm' }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); } catch { window.prompt('คัดลอกข้อความนี้', text); }
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? 'คัดลอกแล้ว ✓' : label}
    </button>
  );
}

/** Read the first sheet of an .xlsx / .xls / .csv file into an array of row objects. */
export async function readSheet(file) {
  const XLSX = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array', raw: false, cellDates: false, codepage: 65001 });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { defval: '', raw: true });
}

export async function downloadTemplate(filename, rows) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = Object.keys(rows[0]).map((k) => ({ wch: Math.max(12, k.length * 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'data');
  XLSX.writeFile(wb, filename);
}

/** Excel date serials (e.g. 46000) in date columns shown as วว/ดด/ปปปป (พ.ศ.), which the import also accepts. */
function tidyRows(rows) {
  return rows.map((r) => {
    const o = {};
    for (const [k, v] of Object.entries(r)) {
      if (/วัน|date/i.test(k) && typeof v === 'number' && v > 20000 && v < 80000) {
        const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
        o[k] = `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear() + 543}`;
      } else o[k] = v === null || v === undefined ? '' : String(v);
    }
    return o;
  });
}

/**
 * Upload button: read a spreadsheet in the browser, show every row in an editable table with the
 * problems found (nothing is saved yet), then save once the user presses นำเข้า.
 */
export function ImportBox({ url, extra = {}, templateName, templateRows, help }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState(null);
  const [cols, setCols] = useState([]);
  const [checks, setChecks] = useState([]);
  const [file, setFile] = useState('');
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');

  async function check(list) {
    try { const r = await api(url, 'POST', { ...extra, rows: list, dryRun: true }); setChecks(r.checks || []); } catch (x) { setErr(x.message); }
  }
  async function pick(f) {
    setBusy(true); setErr(''); setResult(null);
    try {
      const raw = await readSheet(f);
      const list = tidyRows(raw).filter((r) => Object.values(r).some((v) => String(v).trim() !== ''));
      if (!list.length) throw new Error('ไม่พบข้อมูลในไฟล์');
      const keys = [];
      for (const r of list) for (const k of Object.keys(r)) if (!keys.includes(k) && !/^__EMPTY/.test(k)) keys.push(k);
      setCols(keys); setRows(list); setFile(f.name); setChecks([]);
      await check(list);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  }
  const edit = (i, k, v) => setRows((rs) => rs.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  const drop = (i) => { const list = rows.filter((_, n) => n !== i); setRows(list); setChecks(checks.filter((_, n) => n !== i)); };
  const bad = checks.filter((c) => c && c.error).length;
  const good = rows ? rows.length - bad : 0;

  async function save() {
    setBusy(true); setErr('');
    try {
      const r = await api(url, 'POST', { ...extra, rows });
      setResult(r); setRows(null); setChecks([]);
      router.refresh();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  }

  return (
    <div>
      {help && !rows && <div className="alert info small">{help}</div>}
      {!rows && (
        <div className="row" style={{ marginBottom: 10 }}>
          <label className="btn">
            {busy ? 'กำลังอ่านไฟล์…' : 'เลือกไฟล์ Excel / CSV'}
            <input type="file" accept=".xlsx,.xls,.csv" hidden disabled={busy}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pick(f); }} />
          </label>
          {templateRows && (
            <button className="btn ghost" onClick={() => downloadTemplate(templateName, templateRows)}>ดาวน์โหลดไฟล์ตัวอย่าง</button>
          )}
        </div>
      )}

      {rows && (
        <div className="ib">
          <p className="ib-sum">
            📄 {file} · <b>{rows.length}</b> แถว · ยังไม่ได้บันทึก ตรวจและแก้ในตารางได้ แล้วกด <b>นำเข้า</b>
            {bad > 0 && <span className="ib-badn"> · มีปัญหา {bad} แถว (จะถูกข้าม ถ้าไม่แก้)</span>}
          </p>
          <div className="ib-wrap">
            <table className="t ib-t">
              <thead><tr><th>แถว</th><th>สถานะ</th>{cols.map((k) => <th key={k}>{k}</th>)}<th /></tr></thead>
              <tbody>
                {rows.map((r, i) => {
                  const c = checks[i];
                  return (
                    <tr key={i} className={c?.error ? 'ib-bad' : ''}>
                      <td className="muted">{i + 2}</td>
                      <td className="ib-st">{!c ? '…' : c.error ? <span className="ib-err">✕ {c.error}</span> : c.status === 'update' ? <span className="ib-up">อัปเดตของเดิม</span> : <span className="ib-new">เพิ่มใหม่</span>}</td>
                      {cols.map((k) => (
                        <td key={k}><input value={r[k] ?? ''} onChange={(e) => edit(i, k, e.target.value)} onBlur={() => check(rows)} aria-label={`${k} แถว ${i + 2}`} /></td>
                      ))}
                      <td><button type="button" className="ib-del" title="ไม่นำเข้าแถวนี้" onClick={() => drop(i)}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" disabled={busy || !good} onClick={save}>{busy ? 'กำลังนำเข้า…' : `นำเข้า ${good} แถว`}</button>
            <button className="btn ghost" disabled={busy} onClick={() => { setRows(null); setChecks([]); setErr(''); }}>เลือกไฟล์ใหม่</button>
          </div>
        </div>
      )}

      {err && <div className="alert bad">{err}</div>}
      {result && (
        <div className={`alert ${result.errors?.length ? 'warn' : 'ok'}`}>
          {'created' in result && <>เพิ่มใหม่ {result.created} รายการ</>}
          {'updated' in result && <> · อัปเดต {result.updated} รายการ</>}
          {result.errors?.length > 0 && (
            <>
              <div style={{ marginTop: 6 }}>ข้ามไป {result.errors.length} แถว:</div>
              <ul className="small" style={{ margin: '4px 0 0', paddingLeft: 18, maxHeight: 160, overflow: 'auto' }}>
                {result.errors.slice(0, 50).map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
