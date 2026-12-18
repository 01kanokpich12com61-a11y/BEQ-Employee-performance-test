'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, Modal } from '@/components/ui';

export function AddDepartment({ suggest = [] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api('/api/admin/departments', 'POST', { name });
      router.push(`/admin/exams/d/${r.department.id}`);
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>+ เพิ่มแผนก</button>
      {open && (
        <Modal title="เพิ่มแผนก" onClose={() => setOpen(false)}>
          <form onSubmit={save}>
            <label className="f"><span>ชื่อแผนก (ให้ตรงกับช่อง แผนก ในข้อมูลพนักงาน)</span>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น ฝ่ายขาย" autoFocus required />
            </label>
            {suggest.length > 0 && (
              <>
                <div className="small muted" style={{ marginBottom: 6 }}>แผนกที่มีพนักงานอยู่แต่ยังไม่มีในคลัง</div>
                <div className="dchips">{suggest.map((d) => <button type="button" key={d} className="dchip" onClick={() => setName(d)}>{d}</button>)}</div>
              </>
            )}
            <p className="small muted">ระบบจะสร้างด่านช่วงทดลองงาน (วันแรก, 7, 14, 30, 60, 90, 119 วัน) และรอบประเมิน 1 ปีให้ คลังยังว่าง จากนั้นนำเข้าข้อสอบได้เลย</p>
            {err && <div className="alert bad small">{err}</div>}
            <div className="actions">
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>ยกเลิก</button>
              <button className="btn" disabled={busy || !name.trim()}>{busy ? 'กำลังสร้าง…' : 'เพิ่มแผนก'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
