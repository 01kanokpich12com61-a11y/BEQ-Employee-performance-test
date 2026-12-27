'use client';
import { useState } from 'react';
import MoreMenu from '@/components/MoreMenu';
import Help from '@/components/Help';
import { useRouter } from 'next/navigation';
import { api, Modal } from '@/components/ui';
import { thDateTime } from '@/lib/util';

const blank = { username: '', display_name: '', role: 'hr', password: '' };

export default function UsersClient({ users, roles, meId }) {
  const router = useRouter();
  const [edit, setEdit] = useState(null); // null | 'new' | user
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const open = (u) => { setErr(''); setEdit(u); setF(u === 'new' ? blank : { username: u.username, display_name: u.display_name, role: u.role, password: '' }); };
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (edit === 'new') await api('/api/admin/users', 'POST', f);
      else await api(`/api/admin/users/${edit.id}`, 'PATCH', { display_name: f.display_name, role: f.role, ...(f.password ? { password: f.password } : {}) });
      setMsg(edit === 'new' ? `สร้างบัญชี ${f.username} แล้ว แจ้งชื่อผู้ใช้และรหัสผ่านให้เจ้าของบัญชี` : f.password ? 'บันทึกแล้ว และตั้งรหัสผ่านใหม่ เจ้าของบัญชีต้องเข้าสู่ระบบใหม่' : 'บันทึกแล้ว');
      setEdit(null); router.refresh();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const toggle = async (u) => {
    if (u.active && !confirm(`ปิดบัญชี ${u.display_name}? เข้าหลังบ้านไม่ได้จนกว่าจะเปิดอีกครั้ง`)) return;
    try { await api(`/api/admin/users/${u.id}`, 'PATCH', { active: !u.active }); router.refresh(); } catch (x) { setMsg(x.message); }
  };
  const remove = async (u) => {
    if (!confirm(`ลบบัญชี ${u.display_name} (${u.username})? ลบแล้วกู้คืนไม่ได้ ชื่อนี้ยังอยู่ในประวัติการตรวจเดิม`)) return;
    try { await api(`/api/admin/users/${u.id}`, 'DELETE'); router.refresh(); } catch (x) { setMsg(x.message); }
  };
  const suggest = () => {
    const cs = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const a = new Uint32Array(12); crypto.getRandomValues(a);
    setF((v) => ({ ...v, password: Array.from(a, (n) => cs[n % cs.length]).join('') }));
  };

  return (
    <>
      <div className="topbar">
        <h1>ผู้ใช้หลังบ้าน</h1>
        <span className="muted small">{users.filter((u) => u.active).length} บัญชีที่ใช้งาน</span>
        <div className="spacer" />
        <button className="btn" onClick={() => open('new')}>+ เพิ่มผู้ใช้</button>
      </div>
      {msg && <div className="alert ok">{msg}</div>}
      <Help lead="ผู้ดูแลระบบ, HR, COO, CEO ใช้ได้ทุกเมนู · หัวหน้า/ผู้ตรวจ เห็นเฉพาะงานที่มอบหมาย">
        ผู้ดูแลระบบ, HR, COO และ CEO มีสิทธิ์เท่ากัน ใช้งานได้ทุกเมนู รวมถึงเพิ่ม แก้ หรือปิดบัญชีผู้ใช้ ·
        <b>หัวหน้า / ผู้ตรวจ</b> เห็นเฉพาะข้อเขียนที่มอบหมายให้ตรวจ กำหนดผู้ตรวจได้ที่ คลังข้อสอบ → แผนก หรือชุดข้อสอบ
        ระบบบันทึกชื่อของคนที่ตรวจข้อสอบและบันทึกแบบประเมิน · ชื่อผู้ใช้ <b>admin</b> คือรหัสหลัก (ADMIN_PASSWORD ใน Vercel) ใช้ได้เสมอเผื่อกรณีฉุกเฉิน
      </Help>
      <div className="card">
        {users.length === 0 ? (
          <div className="empty">ยังไม่มีบัญชี กด "+ เพิ่มผู้ใช้" เพื่อสร้างบัญชีให้ HR, COO และ CEO</div>
        ) : (
          <div className="tw"><table className="t resp"><thead><tr><th>ชื่อ</th><th>ชื่อผู้ใช้</th><th>บทบาท</th><th>เข้าล่าสุด</th><th></th></tr></thead><tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.active ? '' : 'muted'}>
                <td className="cell-main">{u.display_name}{u.id === meId && <span className="muted small"> (คุณ)</span>}</td>
                <td data-label="ชื่อผู้ใช้"><code>{u.username}</code></td>
                <td data-label="บทบาท"><span className={`pill ${u.role === 'grader' ? '' : 'ok'}`}>{roles[u.role]}</span>{!u.active && <span className="pill bad" style={{ marginLeft: 6 }}>ปิดอยู่</span>}</td>
                <td data-label="เข้าล่าสุด" className="small">{u.last_login_at ? thDateTime(u.last_login_at) : 'ยังไม่เคยเข้า'}</td>
                <td><div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button className="btn ghost sm" onClick={() => open(u)}>แก้ / ตั้งรหัสใหม่</button>
                  {u.id !== meId && (
                    <MoreMenu>
                      <button className="btn ghost sm" onClick={() => toggle(u)}>{u.active ? 'ปิดบัญชี' : 'เปิดบัญชี'}</button>
                      <button className="btn danger sm" onClick={() => remove(u)}>ลบบัญชี</button>
                    </MoreMenu>
                  )}
                </div></td>
              </tr>
            ))}
          </tbody></table></div>
        )}
      </div>

      {edit && (
        <Modal title={edit === 'new' ? 'เพิ่มผู้ใช้หลังบ้าน' : `แก้บัญชี ${edit.username}`} onClose={() => !busy && setEdit(null)}>
          <form onSubmit={save}>
            <label className="f"><span>ชื่อที่แสดง (ใช้เป็นชื่อผู้ตรวจ)</span>
              <input type="text" value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} placeholder="เช่น นภา (HR)" required maxLength={60} /></label>
            <label className="f"><span>ชื่อผู้ใช้ (ใช้ตอนเข้าสู่ระบบ)</span>
              <input type="text" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase().replace(/\s/g, '') })} placeholder="เช่น napa.hr" required disabled={edit !== 'new'} autoCapitalize="none" spellCheck={false} />
              {edit === 'new' && <small className="muted">a–z, 0–9, จุด ขีด ขีดล่าง 3–30 ตัว</small>}</label>
            <label className="f"><span>บทบาท</span>
              <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} disabled={edit !== 'new' && edit.id === meId}>
                {Object.entries(roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
            <label className="f"><span>{edit === 'new' ? 'รหัสผ่าน' : 'รหัสผ่านใหม่ (เว้นว่างถ้าไม่เปลี่ยน)'}</span>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} minLength={8} required={edit === 'new'} autoComplete="new-password" spellCheck={false} placeholder="อย่างน้อย 8 ตัว" style={{ flex: 1 }} />
                <button type="button" className="btn ghost sm" onClick={suggest}>สุ่มให้</button>
              </div>
              <small className="muted">จดรหัสนี้ไว้แจ้งเจ้าของบัญชี ระบบจะไม่แสดงให้ดูอีก เจ้าของบัญชีเปลี่ยนเองได้ที่ "บัญชีของฉัน"</small></label>
            {err && <div className="alert bad">{err}</div>}
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button type="button" className="btn ghost" onClick={() => setEdit(null)} disabled={busy}>ยกเลิก</button>
              <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : edit === 'new' ? 'สร้างบัญชี' : 'บันทึก'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
