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
    window.location.href = '/admin/login';
  }
  if (!res.ok || j.ok === false) throw new Error(j.error || `เกิดข้อผิดพลาด (${res.status})`);
  return j;
}

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { maxWidth: 860 } : undefined} role="dialog" aria-label={title}>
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

/** Upload button: parse a spreadsheet client-side, POST rows to `url`, show the result. */
export function ImportBox({ url, extra = {}, templateName, templateRows, help }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  return (
    <div>
      {help && <div className="alert info small">{help}</div>}
      <div className="row" style={{ marginBottom: 10 }}>
        <label className="btn">
          {busy ? 'กำลังนำเข้า…' : 'เลือกไฟล์ Excel / CSV'}
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            hidden
            disabled={busy}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              setBusy(true); setErr(''); setResult(null);
              try {
                const rows = await readSheet(f);
                if (!rows.length) throw new Error('ไม่พบข้อมูลในไฟล์');
                const r = await api(url, 'POST', { ...extra, rows });
                setResult(r);
                router.refresh();
              } catch (x) { setErr(x.message); }
              finally { setBusy(false); }
            }}
          />
        </label>
        {templateRows && (
          <button className="btn ghost" onClick={() => downloadTemplate(templateName, templateRows)}>ดาวน์โหลดไฟล์ตัวอย่าง</button>
        )}
      </div>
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
