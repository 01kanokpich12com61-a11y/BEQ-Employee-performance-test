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
      await api('/api/admin/exams', 'POST', { action: 'add_department', department: name });
      setOpen(false); setName(''); router.refresh();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>+ เพิ่มชุดข้อสอบของแผนก</button>
      {open && (
        <Modal title="เพิ่มชุดข้อสอบของแผนก" onClose={() => setOpen(false)}>
          <form onSubmit={save}>
            <label className="f"><span>ชื่อแผนก (ให้ตรงกับช่อง แผนก ในข้อมูลพนักงาน)</span>
              <input value={name} onChange={(e) => setName(e.target.value)} list="dept-suggest" placeholder="เช่น ฝ่ายขาย" autoFocus required />
              <datalist id="dept-suggest">{suggest.map((d) => <option key={d} value={d} />)}</datalist>
            </label>
            {suggest.length > 0 && (
              <div className="dchips">
                {suggest.map((d) => <button type="button" key={d} className="dchip" onClick={() => setName(d)}>{d}</button>)}
              </div>
            )}
            <p className="small muted">ระบบจะสร้างชุดด่าน 7 – 119 วันให้แผนกนี้ โดยใช้การตั้งค่าเดียวกับชุดกลาง (คลังข้อสอบว่าง) จากนั้นเข้าไปเพิ่มข้อสอบทีละชุด
              ระหว่างที่คลังยังว่าง พนักงานแผนกนี้จะได้ข้อสอบจากชุดกลางไปก่อน · แบบทดสอบวันแรกใช้ชุดกลางร่วมกันทุกแผนก</p>
            {err && <div className="alert bad small">{err}</div>}
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>ยกเลิก</button>
              <button className="btn" disabled={busy || !name.trim()}>{busy ? 'กำลังสร้าง…' : 'สร้างชุดข้อสอบ'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function RemoveDepartment({ name }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!confirm(`ลบชุดข้อสอบของแผนก "${name}" ทั้งหมด รวมคำถามในคลัง?\n(ถ้าเคยส่งให้พนักงานแล้ว ระบบจะปิดใช้งานแทนการลบ เพื่อเก็บผลสอบไว้)`)) return;
    setBusy(true);
    try {
      const r = await api(`/api/admin/exams?department=${encodeURIComponent(name)}`, 'DELETE');
      if (r.disabled) alert(`ชุดนี้เคยส่งให้พนักงาน ${r.given} ครั้ง จึงปิดใช้งานแทนการลบ (ผลสอบยังอยู่ครบ)`);
      router.refresh();
    } catch (x) { alert(x.message); }
    setBusy(false);
  };
  return <button type="button" className="btn ghost sm" disabled={busy} onClick={go}>{busy ? 'กำลังลบ…' : 'ลบแผนกนี้'}</button>;
}
