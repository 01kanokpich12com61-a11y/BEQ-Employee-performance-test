'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/components/ui';

const STATUS = { pending: 'รอทำ', sent: 'รอทำ', in_progress: 'กำลังทำ', submitted: 'ส่งแล้ว รอ HR ตรวจ', graded: 'ตรวจแล้ว' };

/** Trial data: create sample questions + two trial employees with an exam ready to take; remove it all in one click. */
export default function DemoBox({ status }) {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const has = status.people.length > 0 || status.questions > 0;

  const run = async (action) => {
    if (action === 'clear' && !confirm('ลบพนักงานทดลอง (DEMO01, DEMO02) ผลสอบของพวกเขา และคำถาม [ตัวอย่าง] ทั้งหมด?')) return;
    setBusy(action); setErr(''); setMsg('');
    try {
      const r = await api('/api/admin/demo', 'POST', { action });
      setMsg(action === 'seed' ? `สร้างคำถามตัวอย่าง ${r.questions} ข้อ และพนักงานทดลอง ${r.people.length} คนแล้ว` : `ลบข้อมูลทดลองแล้ว${r.kept ? ` (คำถามที่พนักงานจริงเคยตอบ ${r.kept} ข้อ ถูกปิดไว้แทนการลบ)` : ''}`);
      router.refresh();
    } catch (e) { setErr(e.message); }
    setBusy('');
  };

  return (
    <div className="card demo">
      <div className="row" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <h2>🧪 ทดลองระบบก่อนใช้งานจริง</h2>
          {!has ? (
            <p className="small muted" style={{ margin: 0 }}>กดปุ่มเดียว ระบบจะใส่คำถามตัวอย่างให้ทุกด่าน และสร้างพนักงานทดลอง 2 คน คนหนึ่งได้แบบทดสอบวันแรก อีกคนได้ด่าน 7 วัน ลองทำข้อสอบ ตรวจข้อเขียน และดูรายงานได้ครบ แล้วกดลบทิ้งได้ในคลิกเดียว</p>
          ) : (
            <p className="small muted" style={{ margin: 0 }}>มีข้อมูลทดลองอยู่ (คำถามตัวอย่าง {status.questions} ข้อ) ลองเปิดลิงก์ด้านล่างเพื่อทำข้อสอบแบบที่พนักงานเห็น หรือเข้าหน้าแรกของเว็บแล้วใส่รหัสพนักงานกับรหัสส่วนตัว</p>
          )}
        </div>
        {!has
          ? <button className="btn" disabled={!!busy} onClick={() => run('seed')}>{busy === 'seed' ? 'กำลังสร้าง…' : 'สร้างข้อมูลทดลอง'}</button>
          : <button className="btn ghost" disabled={!!busy} onClick={() => run('clear')}>{busy === 'clear' ? 'กำลังลบ…' : 'ลบข้อมูลทดลองทั้งหมด'}</button>}
      </div>
      {has && status.people.length > 0 && (
        <div className="demo-people">
          {status.people.map((p) => (
            <div key={`${p.code}-${p.milestone}`} className="demo-p">
              <div><b>{p.name}</b><div className="muted small">รหัสพนักงาน <b>{p.code}</b> · รหัสส่วนตัว <b>{p.pin}</b></div></div>
              <div className="muted small">{p.milestone === 1 ? 'แบบทดสอบวันแรก' : p.milestone ? `ด่าน ${p.milestone} วัน` : ''}{p.status ? ` · ${STATUS[p.status] || p.status}` : ''}</div>
              {p.token && <a className="btn sm" href={`/exam/${p.token}`} target="_blank" rel="noreferrer">เปิดข้อสอบ ↗</a>}
            </div>
          ))}
        </div>
      )}
      {msg && <div className="alert ok small" style={{ marginTop: 12, marginBottom: 0 }}>{msg}</div>}
      {err && <div className="alert bad small" style={{ marginTop: 12, marginBottom: 0 }}>{err}</div>}
    </div>
  );
}
