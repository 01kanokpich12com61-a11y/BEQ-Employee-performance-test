'use client';
import { useState } from 'react';
import Help from '@/components/Help';
import { useRouter } from 'next/navigation';
import { api, ActionButton } from '@/components/ui';
import { thDate } from '@/lib/util';
import DateInput from '@/components/DateInput';

const TH_D = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const dow = (iso) => new Date(iso + 'T00:00:00Z').getUTCDay();

export default function HolidaysClient({ holidays, today }) {
  const router = useRouter();
  const [d, setD] = useState('');
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const list = holidays.filter((h) => showPast || h.d >= today);
  const years = [...new Set(list.map((h) => h.d.slice(0, 4)))];

  const add = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api('/api/admin/holidays', 'POST', { d, name }); setD(''); setName(''); router.refresh(); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };

  return (
    <>
      <div className="topbar"><h1>วันหยุด</h1></div>
      <Help lead="ใช้เมื่อชุดข้อสอบตั้งให้นับเฉพาะวันทำงาน">
        ตอนนี้ทุกด่านนับ<b>ทุกวัน</b> รวมเสาร์–อาทิตย์และวันหยุด รายการนี้จึงยังไม่มีผลกับการส่ง
        จะมีผลเมื่อตั้งแบบทดสอบชุดไหนให้ "นับเฉพาะวันทำงาน" (ตั้งได้ในเมนู คลังข้อสอบ → ตั้งค่า) ระบบจะข้ามวันในรายการนี้และเสาร์–อาทิตย์ให้อัตโนมัติ
        ค่าเริ่มต้นใส่วันหยุดตามประกาศธนาคารแห่งประเทศไทยปี 2570 ไว้ให้
      </Help>

      <div className="card">
        <h2>เพิ่มวันหยุด</h2>
        <form className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={add}>
          <label className="f" style={{ marginBottom: 0 }}><span>วันที่</span><DateInput value={d} onChange={(e) => setD(e.target.value)} required /></label>
          <label className="f" style={{ marginBottom: 0, flex: 1, minWidth: 220 }}><span>ชื่อวันหยุด</span><input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น วันหยุดบริษัท" required /></label>
          <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'เพิ่มวันหยุด'}</button>
        </form>
        {d && [0, 6].includes(dow(d)) && <p className="muted small" style={{ marginBottom: 0 }}>วันที่เลือกเป็นวัน{TH_D[dow(d)]} ซึ่งระบบไม่นับเป็นวันทำงานอยู่แล้ว</p>}
        {err && <div className="alert bad" style={{ marginTop: 12 }}>{err}</div>}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>รายการวันหยุด</h2>
          <label className="small muted" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> แสดงวันที่ผ่านมาแล้ว
          </label>
        </div>
        {list.length === 0 ? <div className="empty">ยังไม่มีวันหยุด</div> : years.map((y) => (
          <div key={y} style={{ marginTop: 12 }}>
            <p className="small muted" style={{ margin: '0 0 6px' }}>ปี {Number(y) + 543}</p>
            <div className="tw"><table className="t resp"><tbody>
              {list.filter((h) => h.d.startsWith(y)).map((h) => (
                <tr key={h.d} style={{ opacity: h.d < today ? 0.55 : 1 }}>
                  <td data-label="วันที่" className="nowrap"><b>{thDate(h.d)}</b><div className="muted small">วัน{TH_D[dow(h.d)]}</div></td>
                  <td data-label="วันหยุด">{h.name}</td>
                  <td className="right"><ActionButton url="/api/admin/holidays" method="DELETE" data={{ d: h.d }} confirm={`ลบ "${h.name}" (${thDate(h.d)}) ออกจากวันหยุด?`} onDone={() => router.refresh()}>ลบ</ActionButton></td>
                </tr>
              ))}
            </tbody></table></div>
          </div>
        ))}
      </div>
    </>
  );
}
