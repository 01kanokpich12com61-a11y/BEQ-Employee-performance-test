import Link from 'next/link';
import Help from '@/components/Help';
import { getAdmin, isManager } from '@/lib/auth';
import { waitingFor, FLOW_LABEL } from '@/lib/evalFlow';
import { thDateTime } from '@/lib/util';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ประเมินพนักงาน' };

function Table({ rows, empty }) {
  if (!rows.length) return <p className="muted small" style={{ margin: 0 }}>{empty}</p>;
  return (
    <div className="tw"><table className="t resp">
      <thead><tr><th>พนักงาน</th><th>แผนก</th><th>ระยะ</th><th>ขั้นตอนตอนนี้</th><th>ตั้งแต่</th><th /></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={`${r.employee_id}-${r.stage}`}>
          <td className="cell-main"><b className="nm">{r.full_name}</b>{r.nickname ? <span className="muted small"> ({r.nickname})</span> : null}<div className="muted small">{r.emp_code}</div></td>
          <td data-label="แผนก">{r.department || '-'}</td><td data-label="ระยะ">{r.stage} วัน</td>
          <td data-label="ขั้นตอน"><span className={`pill ${['sup1', 'sup2', 'hr', 'ceo', 'coo'].includes(r.flow) ? 'warn' : r.flow === 'done' ? 'ok' : r.flow === 'self' ? 'started' : 'info'}`}>{FLOW_LABEL[r.flow]}</span></td>
          <td data-label="ตั้งแต่" className="small muted">{r.flow_at ? thDateTime(r.flow_at) : '-'}</td>
          <td><Link className="btn sm" href={`/admin/review/${r.employee_id}/${r.stage}`}>เปิด</Link></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

export default async function ReviewList() {
  const me = await getAdmin();
  const [mine, all] = await Promise.all([waitingFor(me), isManager(me.role) ? waitingFor(me, { mine: false }) : []]);
  const others = all.filter((r) => !mine.some((m) => m.employee_id === r.employee_id && m.stage === r.stage));
  return (
    <>
      <div className="topbar"><h1>ประเมินพนักงาน</h1></div>
      <Help lead="ลำดับ: พนักงาน → หัวหน้าชั้นต้น → หัวหน้าชั้นสูงสุด → HR → CEO → COO → พนักงานรับทราบ">พนักงานเขียนความเห็นและเซ็น → หัวหน้าชั้นต้น<b>ทุกคน</b>ให้คะแนนและความเห็น → หัวหน้าชั้นสูงสุด<b>ทุกคน</b>ให้คะแนนและความเห็น → HR ตรวจทานและเซ็น → CEO ให้ความเห็นและเซ็น → COO เลือกผลและเซ็น → พนักงานเซ็นรับทราบผล · ทุกคนเซ็นบนจอ · ชั้นไหนมีหัวหน้าหลายคน ต้องประเมินครบทุกคนก่อนจึงไปขั้นถัดไป</Help>
      <div className="card">
        <h2>รอคุณประเมิน / เซ็น</h2>
        <Table rows={mine} empty="ไม่มีแบบประเมินที่รอคุณตอนนี้" />
      </div>
      {isManager(me.role) && (
        <div className="card">
          <h2>กำลังดำเนินการทั้งหมด</h2>
          <Table rows={others} empty="ไม่มีแบบประเมินที่ค้างอยู่" />
        </div>
      )}
    </>
  );
}
