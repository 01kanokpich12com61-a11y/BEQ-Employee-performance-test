'use client';
import { Fragment, useMemo, useState } from 'react';
import MoreMenu from '@/components/MoreMenu';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, Modal, ImportBox, ActionButton } from '@/components/ui';
import { thDate } from '@/lib/util';
import Journey from '@/components/Journey';
import DateInput from '@/components/DateInput';
import { withTitle, NAME_TITLES } from '@/lib/util';

const EMPTY = { emp_code: '', name_title: '', full_name: '', department: '', position: '', phone: '', email: '', start_date: '' };

const deptKey = (d) => String(d || '').trim().toLowerCase().replace(/^(แผนก|ฝ่าย)\s*/, '').replace(/\s+/g, '');

export default function EmployeesClient({ employees, exams, departments = [] }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('active');
  const [edit, setEdit] = useState(null);
  const [importing, setImporting] = useState(false);
  const [codeFor, setCodeFor] = useState(null);
  const [assignFor, setAssignFor] = useState(null);
  const [dept, setDept] = useState('');
  const depts = useMemo(() => [...new Set(employees.map((e) => e.department).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')), [employees]);

  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (filter === 'active' && !e.active) return false;
      if (filter === 'inactive' && e.active) return false;
      if (filter === 'unlinked' && (e.linked || !e.active)) return false;
      if (filter === 'probation' && (!e.active || e.days > 119)) return false;
      if (dept && (e.department || '') !== dept) return false;
      if (!s) return true;
      return [e.emp_code, e.full_name, e.department, e.position, e.phone].some((v) => (v || '').toLowerCase().includes(s));
    }).sort((a, b) => (!a.department) - (!b.department) || (a.department || '').localeCompare(b.department || '', 'th')
      || String(a.emp_code).localeCompare(String(b.emp_code), 'th', { numeric: true }));
  }, [employees, search, filter, dept]);

  return (
    <>
      <div className="topbar">
        <h1>พนักงาน</h1>
        <span className="muted small">{employees.filter((e) => e.active).length} คนที่ใช้งาน</span>
        <div className="spacer" />
        <a className="btn ghost" href="/api/admin/export?type=employees">ส่งออก CSV</a>
        <button className="btn ghost" onClick={() => setImporting(true)}>นำเข้าจาก Excel</button>
        <button className="btn" onClick={() => setEdit({ ...EMPTY })}>+ เพิ่มพนักงาน</button>
      </div>

      <div className="card">
        <div className="row" style={{ marginBottom: 12 }}>
          <input type="search" placeholder="ค้นหา ชื่อ / รหัส / แผนก" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 320 }} />
          <select className="inline" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="active">ใช้งานอยู่</option>
            <option value="probation">อยู่ในช่วงทดลองงาน (≤119 วัน)</option>
            <option value="unlinked">ยังไม่ผูก LINE</option>
            <option value="inactive">ปิดใช้งาน</option>
            <option value="all">ทั้งหมด</option>
          </select>
          <select className="inline" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="แผนก">
            <option value="">ทุกแผนก</option>
            {depts.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <span className="muted small">{list.length} รายการ</span>
        </div>
        <div className="tw">
          <table className="t resp">
            <thead><tr><th>รหัส</th><th>ชื่อ-นามสกุล</th><th>แผนก / ตำแหน่ง</th><th>เริ่มงาน</th><th>LINE</th><th>เส้นทาง 119 วัน</th><th></th></tr></thead>
            <tbody>
              {list.length === 0 && <tr><td colSpan={7} className="empty">ไม่พบพนักงาน</td></tr>}
              {list.map((e, i) => (<Fragment key={e.id}>
                {(i === 0 || (list[i - 1].department || '') !== (e.department || '')) && (
                  <tr className="emp-group"><td colSpan={7}>{e.department || 'ไม่ระบุแผนก'} <span className="muted">· {list.filter((x) => (x.department || '') === (e.department || '')).length} คน</span></td></tr>
                )}
                <tr style={e.active ? undefined : { opacity: 0.55 }}>
                  <td data-label="รหัส" className="mono nowrap">{e.emp_code}</td>
                  <td className="cell-main">{withTitle(e)}{!e.active && <> <span className="pill">ปิดใช้งาน</span></>}
                    {e.ext && <div><span className="pill warn" title={`สิ้นสุดทดลองงาน ${thDate(e.ext.end)}`}>ยืดทดลองงาน +{e.ext.total} วัน</span></div>}</td>
                  <td data-label="แผนก" className="small">{e.department || '-'}<div className="muted">{e.position}</div></td>
                  <td data-label="เริ่มงาน" className="nowrap small">{thDate(e.start_date)}<div className="muted">อายุงาน {e.days} วัน</div></td>
                  <td data-label="LINE">
                    {e.linked
                      ? <span className="pill ok" title={e.line_display_name || ''}>ผูกแล้ว</span>
                      : <button className="btn ghost sm" onClick={() => setCodeFor(e)}>รหัส {e.link_code}</button>}
                  </td>
                  <td data-label="เส้นทาง">
                    {e.is_head && !e.no_exam && <span className="pill info" style={{ marginRight: 4 }}>หัวหน้าชั้นต้น</span>}
                    {e.no_exam ? <span className="pill">ผู้บริหาร · ไม่ต้องสอบ</span> : <Journey size="sm" today={e.days} stops={e.stops} />}
                  </td>
                  <td className="nowrap">
                    <button className="btn ghost sm" onClick={() => setEdit({ ...e })}>แก้ไข</button>
                    <MoreMenu>
                      <button className="btn ghost sm" onClick={() => setAssignFor(e)}>ส่งข้อสอบ</button>
                      <Link className="btn ghost sm" href={`/admin/eval/${e.id}`}>แบบประเมิน</Link>
                    </MoreMenu>
                  </td>
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          <span className="lg-dot passed" />ผ่าน <span className="lg-dot failed" />ไม่ผ่าน <span className="lg-dot waiting" />รอดำเนินการตรวจสอบ <span className="lg-dot open" />ส่งแล้ว รอพนักงานทำ <span className="lg-dot missed" />เลยกำหนด ไม่ได้ทำ <span className="lg-dot" />ยังไม่ถึง
        </p>
      </div>

      {edit && <EmployeeForm emp={edit} departments={departments} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); router.refresh(); }} />}

      {importing && (
        <Modal title="นำเข้าพนักงานจาก Excel / CSV" onClose={() => setImporting(false)} wide={1180}>
          <ImportBox
            url="/api/admin/employees/import"
            templateName="แบบฟอร์มนำเข้าพนักงาน.xlsx"
            templateRows={[
              { 'รหัสพนักงาน': 'EMP001', 'คำนำหน้า': 'นาย', 'ชื่อ-นามสกุล': 'สมชาย ใจดี', 'แผนก': 'ฝ่ายผลิต', 'ตำแหน่ง': 'พนักงานฝ่ายผลิต', 'เบอร์โทร': '0812345678', 'อีเมล': '', 'วันเริ่มงาน': '01/12/2569' },
              { 'รหัสพนักงาน': 'EMP002', 'คำนำหน้า': 'นางสาว', 'ชื่อ-นามสกุล': 'สมหญิง รักงาน', 'แผนก': 'ฝ่ายขาย', 'ตำแหน่ง': 'พนักงานขาย', 'เบอร์โทร': '0898765432', 'อีเมล': 'somying@example.com', 'วันเริ่มงาน': '08/12/2569' },
            ]}
            help={<>คอลัมน์ที่ต้องมี: <b>รหัสพนักงาน, ชื่อ-นามสกุล, วันเริ่มงาน</b> (ไม่บังคับ: คำนำหน้า, แผนก, ตำแหน่ง, เบอร์โทร, อีเมล, ไม่ต้องสอบ — ใส่ "ใช่" สำหรับผู้บริหาร) · วันที่ใช้ วว/ดด/ปปปป (พ.ศ. หรือ ค.ศ.) เช่น 26/10/2569 · ถ้ารหัสพนักงานซ้ำกับที่มีอยู่ ระบบจะอัปเดตข้อมูลให้</>}
          />
          <div className="actions"><button className="btn ghost" onClick={() => setImporting(false)}>ปิด</button></div>
        </Modal>
      )}

      {codeFor && (
        <Modal title="รหัสผูกบัญชี LINE" onClose={() => setCodeFor(null)}>
          <p>ให้ <b>{codeFor.full_name}</b> เพิ่มเพื่อน LINE OA ของบริษัท แล้วพิมพ์รหัสนี้ในแชต:</p>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: 8, textAlign: 'center', margin: '14px 0', color: 'var(--brand)' }}>{codeFor.link_code}</div>
          <p className="muted small">หลังผูกบัญชีแล้ว แบบทดสอบที่ค้างอยู่จะถูกส่งให้ทันที รหัสนี้ใช้เข้าดูแบบทดสอบที่หน้าแรกของเว็บได้ด้วย (คู่กับรหัสพนักงาน)</p>
          <div className="actions">
            <ActionButton url={`/api/admin/employees/${codeFor.id}`} method="PUT" data={{ action: 'newcode' }} confirm="สร้างรหัสใหม่? รหัสเดิมจะใช้ไม่ได้" onDone={() => setCodeFor(null)}>สร้างรหัสใหม่</ActionButton>
            <button className="btn" onClick={() => setCodeFor(null)}>ปิด</button>
          </div>
        </Modal>
      )}

      {assignFor && <AssignForm emp={assignFor} exams={exams} onClose={() => setAssignFor(null)} />}
    </>
  );
}

function EmployeeForm({ emp, departments = [], onClose, onSaved }) {
  const [f, setF] = useState(emp);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const isNew = !emp.id;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={isNew ? 'เพิ่มพนักงาน' : `แก้ไข: ${withTitle(emp)}`} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        try {
          await api(isNew ? '/api/admin/employees' : `/api/admin/employees/${emp.id}`, isNew ? 'POST' : 'PUT', f);
          onSaved();
        } catch (x) { setErr(x.message); setBusy(false); }
      }}>
        <div className="grid g2">
          <label className="f"><span>รหัสพนักงาน *</span><input type="text" value={f.emp_code} onChange={set('emp_code')} required /></label>
          <label className="f"><span>วันเริ่มงาน *</span><DateInput value={f.start_date || ''} onChange={set('start_date')} required /></label>
        </div>
        <div className="grid g-title">
          <label className="f"><span>คำนำหน้า</span><input type="text" list="name-titles" value={f.name_title || ''} onChange={set('name_title')} placeholder="นาย / นาง / นางสาว" />
            <datalist id="name-titles">{NAME_TITLES.map((t) => <option key={t} value={t} />)}</datalist></label>
          <label className="f"><span>ชื่อ-นามสกุล *</span><input type="text" value={f.full_name} onChange={set('full_name')} required /></label>
        </div>
        <div className="grid g2">
          <label className="f"><span>แผนก <span className="muted small">(ใช้เลือกชุดข้อสอบ)</span></span><input type="text" list="emp-depts" value={f.department || ''} onChange={set('department')} />
            <datalist id="emp-depts">{departments.map((d) => <option key={d} value={d} />)}</datalist></label>
          <label className="f"><span>ตำแหน่ง</span><input type="text" value={f.position || ''} onChange={set('position')} /></label>
          <label className="f"><span>เบอร์โทร</span><input type="text" value={f.phone || ''} onChange={set('phone')} /></label>
          <label className="f"><span>อีเมล</span><input type="email" value={f.email || ''} onChange={set('email')} /></label>
        </div>
        <label className="f-check">
          <input type="checkbox" checked={!!f.no_exam} onChange={(e) => setF({ ...f, no_exam: e.target.checked })} />
          <span><b>ผู้บริหาร · ไม่ต้องสอบ</b><br /><span className="muted small">ไม่ส่งแบบทดสอบและไม่มีแบบประเมินทดลองงาน · ข้อสอบที่ส่งไปแล้วแต่ยังไม่เปิดทำจะถูกยกเลิก</span></span>
        </label>
        {!f.no_exam && (
          <label className="f-check">
            <input type="checkbox" checked={!!f.is_head} onChange={(e) => setF({ ...f, is_head: e.target.checked })} />
            <span><b>หัวหน้าชั้นต้น</b><br /><span className="muted small">หลังผ่านทดลองงาน สอบเฉพาะข้อสอบหัวหน้าชั้นต้นของแผนก (ทุก 6 เดือน หรือทุกไตรมาส ตามที่ตั้งในคลังข้อสอบ) แทนข้อสอบพนักงานประจำ · ไม่มีแบบประเมิน</span></span>
          </label>
        )}
        {!isNew && !f.no_exam && <ExtendBox emp={emp} />}
        {!isNew && (
          <div className="alert info small">
            LINE: {emp.linked ? <>ผูกแล้ว {emp.line_display_name && `(${emp.line_display_name})`}</> : <>ยังไม่ผูก · รหัสผูก <b>{emp.link_code}</b></>}
          </div>
        )}
        {err && <div className="alert bad">{err}</div>}
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          <div className="row">
            {!isNew && emp.linked && <ActionButton url={`/api/admin/employees/${emp.id}`} method="PUT" data={{ action: 'unlink' }} confirm="ยกเลิกการผูก LINE ของพนักงานคนนี้? (เช่น เปลี่ยนโทรศัพท์)" onDone={onClose}>ยกเลิกผูก LINE</ActionButton>}
            {!isNew && <ActionButton url={`/api/admin/employees/${emp.id}`} method="PUT" data={{ action: 'toggle' }} onDone={onClose}>{emp.active ? 'ปิดใช้งาน (ลาออก)' : 'เปิดใช้งาน'}</ActionButton>}
            {!isNew && <ActionButton className="btn danger sm" url={`/api/admin/employees/${emp.id}`} method="DELETE" confirm={`ลบ ${emp.full_name} และผลสอบทั้งหมดของคนนี้ถาวร? กู้คืนไม่ได้`} onDone={onClose}>ลบ</ActionButton>}
          </div>
          <div className="row">
            <button type="button" className="btn ghost" onClick={onClose}>ยกเลิก</button>
            <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function AssignForm({ emp, exams, onClose }) {
  const router = useRouter();
  // Their department's sets and the shared sets, minus milestones they already have.
  const k = deptKey(emp.department);
  const given = new Set(exams.filter((x) => emp.asg[`${x.id}:${x.milestone_day}`]).map((x) => x.milestone_day));
  const available = exams
    .filter((x) => !given.has(x.milestone_day) && x.department && deptKey(x.department) === k)
    .sort((a, b) => a.milestone_day - b.milestone_day);
  const [examId, setExamId] = useState(available[0]?.id || '');
  const [send, setSend] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  return (
    <Modal title={`ส่งแบบทดสอบให้ ${emp.full_name}`} onClose={onClose}>
      {available.length === 0 ? (exams.some((x) => x.department && deptKey(x.department) === k)
        ? <p>พนักงานคนนี้มีแบบทดสอบครบทุกชุดแล้ว ดูได้ที่ <Link href="/admin/assignments">การส่งแบบทดสอบ</Link></p>
        : <p>แผนก <b>{emp.department || '(ไม่ได้กรอก)'}</b> ยังไม่มีข้อสอบในคลัง เพิ่มแผนกได้ที่ <Link href="/admin/exams">คลังข้อสอบ</Link> หรือแก้แผนกของพนักงานคนนี้</p>) : <>
        <p className="muted small">ปกติระบบส่งให้อัตโนมัติตามอายุงาน ใช้เมนูนี้เมื่อต้องการส่งก่อนกำหนดหรือส่งย้อนหลัง</p>
        <label className="f"><span>แบบทดสอบ</span>
          <select value={examId} onChange={(e) => setExamId(e.target.value)}>
            {available.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>
        </label>
        <label className="row small"><input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} /> ส่งลิงก์ทาง LINE ทันที {!emp.linked && <span className="pill warn">พนักงานยังไม่ผูก LINE</span>}</label>
      </>}
      {msg && <div className={`alert ${msg.ok ? 'ok' : 'warn'}`} style={{ marginTop: 12 }}>{msg.text}</div>}
      <div className="actions">
        <button className="btn ghost" onClick={onClose}>ปิด</button>
        {available.length > 0 && !msg && (
          <button className="btn" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              const r = await api('/api/admin/assignments', 'POST', { employee_id: emp.id, exam_id: examId, send });
              const link = `${window.location.origin}/exam/${r.token}`;
              setMsg({
                ok: !send || r.sendResult?.ok,
                text: <>สร้างแบบทดสอบแล้ว{send && (r.sendResult?.ok ? ' และส่ง LINE เรียบร้อย' : ` แต่ส่ง LINE ไม่สำเร็จ: ${r.sendResult?.error}`)}
                  <div className="small mono" style={{ marginTop: 6, wordBreak: 'break-all' }}>{link}</div></>,
              });
              router.refresh();
            } catch (e) { setMsg({ ok: false, text: e.message }); }
            setBusy(false);
          }}>{busy ? 'กำลังสร้าง…' : 'สร้างแบบทดสอบ'}</button>
        )}
      </div>
    </Modal>
  );
}

/** ยืดระยะทดลองงาน: any number of days; rounds still to come move later, or an extra final round is added. */
function ExtendBox({ emp }) {
  const router = useRouter();
  const [days, setDays] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [ext, setExt] = useState(emp.ext);
  async function go(method) {
    if (method === 'DELETE' && !confirm('ยกเลิกการยืดทดลองงานครั้งล่าสุด?')) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api(`/api/admin/employees/${emp.id}/extend`, method, method === 'POST' ? { days: Number(days), note } : undefined);
      setMsg({ ok: true, t: method === 'DELETE' ? 'ยกเลิกการยืดครั้งล่าสุดแล้ว'
        : r.mode === 'round' ? `ยืดแล้ว · เพิ่มรอบสอบและประเมินใหม่ที่ ${r.stage} วัน` : `ยืดแล้ว · รอบที่ยังไม่ถึงเลื่อนออกไป ${days} วัน` });
      setDays(''); setNote('');
      router.refresh();
      const total = (ext?.total || 0) + (method === 'POST' ? Number(days) : -(ext?.rows?.at(-1)?.days || 0));
      setExt(total > 0 ? { ...(ext || {}), total, end: null, rows: method === 'POST' ? [...(ext?.rows || []), { id: Date.now(), days: Number(days), note }] : (ext?.rows || []).slice(0, -1) } : null);
    } catch (x) { setMsg({ ok: false, t: x.message }); }
    setBusy(false);
  }
  return (
    <div className="xt">
      <div className="xt-head"><b>ยืดระยะทดลองงาน</b>
        {ext ? <span className="pill warn">ยืดแล้ว {ext.total} วัน{ext.end ? ` · สิ้นสุด ${thDate(ext.end)}` : ''}</span> : <span className="muted small">ปกติสิ้นสุดที่ 119 วัน</span>}</div>
      <p className="muted small" style={{ margin: '4px 0 8px' }}>
        ถ้ายังไม่ถึงรอบ 119 วัน รอบสอบและประเมินที่ยังไม่ถึงจะเลื่อนออกไปตามจำนวนวันที่ยืด · ถ้าผ่านรอบ 119 วันไปแล้ว ระบบเพิ่มรอบสอบ (ชุด 119 วัน) และแบบประเมินใหม่ตอนครบช่วงที่ยืด
      </p>
      {ext?.rows?.length > 0 && (
        <ul className="xt-list">{ext.rows.map((r) => <li key={r.id}>+{r.days} วัน{r.note ? ` · ${r.note}` : ''}{r.by ? <span className="muted"> · {r.by}</span> : null}</li>)}</ul>
      )}
      <div className="xt-row">
        <label className="f"><span>ยืดเพิ่ม (วัน)</span><input type="number" min="1" max="240" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} placeholder="เช่น 30" /></label>
        <label className="f"><span>เหตุผล (ไม่บังคับ)</span><input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ผลประเมิน 119 วัน: ทดลองงานต่อ" /></label>
      </div>
      <div className="row">
        <button type="button" className="btn sm" disabled={busy || !(Number(days) > 0)} onClick={() => go('POST')}>{busy ? 'กำลังบันทึก…' : 'ยืดทดลองงาน'}</button>
        {ext && <button type="button" className="btn ghost sm" disabled={busy} onClick={() => go('DELETE')}>ยกเลิกการยืดครั้งล่าสุด</button>}
      </div>
      {msg && <div className={`alert ${msg.ok ? 'ok' : 'bad'} small`} style={{ marginTop: 8 }}>{msg.t}</div>}
    </div>
  );
}
