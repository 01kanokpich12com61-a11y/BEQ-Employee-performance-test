'use client';
import { useEffect, useState } from 'react';

// A page left open across an update asks for code files that no longer exist. That is not a real
// fault: reload once by itself. Anything else: say so in Thai, with the detail HR can send us.
const STALE = /ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to find Server Action|deployment/i;

export default function ErrorScreen({ error, reset }) {
  const stale = STALE.test(`${error?.name || ''} ${error?.message || ''}`);
  const [reloading, setReloading] = useState(false);
  useEffect(() => {
    if (!stale) return;
    const key = 'hr-auto-reload';
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last > 30000) {
      try { sessionStorage.setItem(key, String(Date.now())); } catch {}
      setReloading(true);
      window.location.reload();
    }
  }, [stale]);
  return (
    <div className="err-screen" role="alert">
      <div className="err-ico" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
      </div>
      {stale || reloading ? (
        <>
          <h2>ระบบเพิ่งอัปเดต</h2>
          <p>กำลังโหลดหน้านี้ใหม่ให้… ถ้ายังไม่ขึ้น กดปุ่มด้านล่าง</p>
        </>
      ) : (
        <>
          <h2>หน้านี้เปิดไม่สำเร็จ</h2>
          <p>ลองกด "โหลดใหม่" อีกครั้ง ถ้ายังเป็นอยู่ ส่งภาพหน้าจอนี้ให้ผู้ดูแลระบบ</p>
          {error?.message && <code className="err-detail">{String(error.message).slice(0, 300)}{error.digest ? ` · ${error.digest}` : ''}</code>}
        </>
      )}
      <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
        <button className="btn" onClick={() => window.location.reload()}>โหลดใหม่</button>
        {!stale && reset && <button className="btn ghost" onClick={() => reset()}>ลองอีกครั้ง</button>}
        <button className="btn ghost" onClick={() => history.back()}>ย้อนกลับ</button>
      </div>
    </div>
  );
}
