'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, Modal } from '@/components/ui';
import { stageLabel, isPeriodic, isQuarter } from '@/lib/stage';
import PdfImport from '../../[id]/PdfImport';
import DateInput from '@/components/DateInput';

function StageCard({ x }) {
  const total = x.mc + x.es;
  const short = x.draw_all === false && (x.mc < x.mc_count || x.es < x.essay_count);
  let pill = <span className="pill ok">พร้อมใช้</span>;
  if (!x.active) pill = <span className="pill">ปิดใช้งาน</span>;
  else if (x.mode === 'hr') pill = <span className="pill sent">HR บันทึกผล</span>;
  else if (!total) pill = <span className="pill bad">ยังไม่มีข้อสอบ</span>;
  else if (short) pill = <span className="pill warn">ข้อยังน้อย</span>;
  if (x.active && x.pending > 0) pill = <span className="pill warn">รอเฉลย {x.pending} ข้อ</span>;
  return (
    <Link href={`/admin/exams/${x.id}`} className="stage-card" style={{ opacity: x.active ? 1 : 0.55 }}>
      <div className="stage-top"><span className={`stage-day ${isQuarter(x.milestone_day) ? 'q' : ''}`}>{stageLabel(x.milestone_day)}</span>{pill}</div>
      <div className="stage-title">{x.title}</div>
      <div className="small muted">
        {isQuarter(x.milestone_day) && <>{x.exam_on ? `วันสอบ ${thD(x.exam_on)}${x.open_time ? ` ${x.open_time}` : ''}${x.close_on && x.close_on !== x.exam_on ? ` – ${thD(x.close_on)}` : ''}${x.close_time ? `${x.close_on && x.close_on !== x.exam_on ? ' ' : ' – '}${x.close_time} น.` : ''}` : 'ยังไม่ได้ตั้งวันสอบ'}<br /></>}
        {!isQuarter(x.milestone_day) && (x.open_time || x.close_time) && <>🗓 สอบได้ {x.open_time || 'ทั้งวัน'} – {x.close_time || 'สิ้นวัน'}<br /></>}
        {x.mode === 'hr' ? <>HR ประเมินและกรอกคะแนนเอง<br /></> : <>ในคลัง ตรวจอัตโนมัติ {x.mc} · {x.grader_names || 'HR'} ตรวจ {x.es} ข้อ<br /></>}
        {x.mode === 'hr' ? (x.given ? `บันทึกผลแล้ว ${x.given} คน` : '') : <>{x.draw_all === false ? `สุ่มต่อคน ${x.mc_count} + ${x.essay_count} ข้อ` : `ทำทุกข้อ ${total} ข้อ`}{x.time_limit_min ? ` · ⏱ ${x.time_limit_min} นาที` : ''}{x.auto_send === false ? ' · HR กดส่งเอง' : ''}{x.given ? ` · ส่งแล้ว ${x.given} คน` : ''}</>}
      </div>
    </Link>
  );
}

const thD = (iso) => String(iso).slice(0, 10).split('-').reverse().map((v, i) => (i === 2 ? Number(v) + 543 : v)).join('/');

export default function DeptClient({ dept, exams, staff, heads = 0 }) {
  const router = useRouter();
  const [importing, setImporting] = useState(false);
  const [rename, setRename] = useState(false);
  const [busy, setBusy] = useState('');
  const who = (x) => x.audience || 'staff';
  const probation = exams.filter((x) => x.milestone_day < 360 && who(x) === 'staff');
  const rounds = exams.filter((x) => isPeriodic(x.milestone_day) && who(x) === 'staff');
  const quarters = exams.filter((x) => isQuarter(x.milestone_day) && who(x) === 'staff');
  const hRounds = exams.filter((x) => isPeriodic(x.milestone_day) && who(x) === 'head');
  const hQuarters = exams.filter((x) => isQuarter(x.milestone_day) && who(x) === 'head');
  const [addQ, setAddQ] = useState(null); // 'staff' | 'head'
  const [addS, setAddS] = useState(false);
  // one group at a time; the choice is kept in the address (#probation / #staff / #head) so refresh and back keep it
  const [tab, setTab] = useState('probation');
  useEffect(() => {
    const h = window.location.hash.replace('#', '');
    if (['probation', 'staff', 'head'].includes(h)) setTab(h);
  }, []);
  const pick = (t) => { setTab(t); try { history.replaceState(null, '', `#${t}`); } catch {} };
  const setCycle = async (cycle, audience) => {
    const cur = audience === 'head' ? (dept.head_cycle || 'half') : dept.cycle;
    if (cycle === cur) return;
    const whom = audience === 'head' ? 'หัวหน้าชั้นต้น' : 'พนักงานประจำ';
    if (!confirm(cycle === 'quarter' ? `เปลี่ยน${whom}เป็นสอบทุกไตรมาส? รอบ 6 เดือนของ${whom}จะถูกปิดใช้งาน (ไม่ลบ)` : `เปลี่ยน${whom}เป็นสอบทุก 6 เดือน? ไตรมาสของ${whom}จะถูกปิดใช้งาน (ไม่ลบ)`)) return;
    setBusy('cycle');
    try { await api(`/api/admin/departments/${dept.id}`, 'PUT', { action: 'cycle', cycle, audience }); router.refresh(); } catch (e) { alert(e.message); }
    setBusy('');
  };

  const act = async (what, audience) => {
    setBusy(what + (audience || ''));
    try {
      if (what === 'round') { await api(`/api/admin/departments/${dept.id}`, 'PUT', { action: 'add_round', audience }); router.refresh(); }
      if (what === 'delete') {
        if (!confirm(`ลบแผนก "${dept.name}" พร้อมข้อสอบทุกด่านในคลังของแผนกนี้?`)) { setBusy(''); return; }
        await api(`/api/admin/departments/${dept.id}`, 'DELETE');
        router.push('/admin/exams'); return;
      }
    } catch (e) { alert(e.message); }
    setBusy('');
  };

  // one block for staff or heads: 6-monthly / quarterly switch, add button and the round cards
  const Rounds = ({ audience, cycle, rs, qs }) => (
    <>
      <div className="row" style={{ margin: '0 0 10px', alignItems: 'center' }}>
        <span className="seg seg-sm" role="radiogroup" aria-label="รอบสอบ">
          <button type="button" className={cycle !== 'quarter' ? 'on' : ''} disabled={!!busy} onClick={() => setCycle('half', audience)}>ทุก 6 เดือน</button>
          <button type="button" className={cycle === 'quarter' ? 'on' : ''} disabled={!!busy} onClick={() => setCycle('quarter', audience)}>ทุกไตรมาส</button>
        </span>
        <span className="spacer" />
        {cycle === 'quarter'
          ? <button type="button" className="btn ghost sm" onClick={() => setAddQ(audience)}>+ เพิ่มไตรมาส</button>
          : <button type="button" className="btn ghost sm" disabled={!!busy} onClick={() => act('round', audience)}>{busy === 'round' + audience ? 'กำลังเพิ่ม…' : '+ เพิ่มรอบถัดไป'}</button>}
      </div>
      {cycle === 'quarter' ? (
        <>
          <p className="small muted" style={{ marginTop: -4 }}>สอบพร้อมกันตามวันสอบที่ตั้ง เฉพาะคนที่ผ่านทดลองงานแล้ว ณ วันสอบ · ระบบส่งลิงก์เช้าวันสอบ</p>
          {qs.length ? <div className="stage-grid">{qs.map((x) => <StageCard key={x.id} x={x} />)}</div>
            : <div className="card small muted">ยังไม่มีไตรมาส กด + เพิ่มไตรมาส</div>}
        </>
      ) : (
        <>
          <p className="small muted" style={{ marginTop: -4 }}>สอบเมื่อครบ 1 ปี แล้วทุก 6 เดือน นับจากวันเริ่มงานของแต่ละคน</p>
          {rs.length ? <div className="stage-grid">{rs.map((x) => <StageCard key={x.id} x={x} />)}</div>
            : <div className="card small muted">ยังไม่มีรอบ กด + เพิ่มรอบถัดไป</div>}
        </>
      )}
    </>
  );

  return (
    <>
      <div className="topbar">
        <div>
          <div className="small"><Link href="/admin/exams">คลังข้อสอบ</Link> /</div>
          <h1>{dept.name}</h1>
          <div className="small muted">พนักงานในแผนก {staff} คน{heads ? ` · หัวหน้าชั้นต้น ${heads} คน` : ''}</div>
        </div>
        <div className="spacer" />
        <button type="button" className="btn ghost" onClick={() => setRename(true)}>เปลี่ยนชื่อ</button>
        <button type="button" className="btn ghost" disabled={!!busy} onClick={() => act('delete')}>ลบแผนก</button>
        <button type="button" className="btn" onClick={() => setImporting(true)}>นำเข้าข้อสอบ (หลายไฟล์ได้)</button>
      </div>

      <div className="dept-tabs" role="tablist" aria-label="กลุ่มข้อสอบ">
        {[['probation', 1, 'พนักงานทดลองงาน', probation.length], ['staff', 2, 'พนักงานประจำ', (dept.cycle === 'quarter' ? quarters : rounds).length], ['head', 3, 'หัวหน้าชั้นต้น', ((dept.head_cycle || 'half') === 'quarter' ? hQuarters : hRounds).length]].map(([k, n, label, count]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`dt-${k} ${tab === k ? 'on' : ''}`} onClick={() => pick(k)}>
            <b>{n}</b> {label} <span className="dt-count">{count}</span>
          </button>
        ))}
      </div>

      {tab === 'probation' && <section className="exam-group eg-probation" role="tabpanel">
        <h2 className="exam-group-h"><span className="eg-no">1</span> พนักงานทดลองงาน <span className="muted small">วันแรก – 119 วัน</span>
          <span className="pill ok">มีแบบประเมิน</span>
          <span className="spacer" />
          <button type="button" className="btn ghost sm" onClick={() => setAddS(true)}>+ เพิ่มด่าน</button>
        </h2>
        <p className="small muted" style={{ marginTop: -4 }}>ทุกคนที่เริ่มงานใหม่ · ด่าน 7, 30, 60, 90, 119 วัน มีแบบประเมินให้หัวหน้า HR CEO และ COO เซ็นต่อจากข้อสอบ</p>
        <div className="stage-grid">{probation.map((x) => <StageCard key={x.id} x={x} />)}</div>
      </section>}

      {tab === 'staff' && <section className="exam-group eg-staff" role="tabpanel">
        <h2 className="exam-group-h"><span className="eg-no">2</span> พนักงานประจำ <span className="muted small">ผ่านทดลองงานแล้ว</span>
          <span className="pill pending">ไม่มีแบบประเมิน</span>
        </h2>
        <p className="small muted" style={{ marginTop: -4 }}>พนักงานที่ผ่านทดลองงานแล้ว ยกเว้นคนที่ติ๊ก "หัวหน้าชั้นต้น" (สอบชุดของหัวหน้าแทน)</p>
        <Rounds audience="staff" cycle={dept.cycle} rs={rounds} qs={quarters} />
      </section>}

      {tab === 'head' && <section className="exam-group eg-head" role="tabpanel">
        <h2 className="exam-group-h"><span className="eg-no">3</span> หัวหน้าชั้นต้น <span className="muted small">{heads ? `${heads} คน` : 'ยังไม่มีคนที่ติ๊กเป็นหัวหน้า'}</span>
          <span className="pill pending">ไม่มีแบบประเมิน</span>
        </h2>
        <p className="small muted" style={{ marginTop: -4 }}>เฉพาะพนักงานแผนกนี้ที่ติ๊ก "หัวหน้าชั้นต้น" ในหน้าพนักงาน · หลังผ่านทดลองงานสอบชุดนี้แทนชุดพนักงานประจำ</p>
        <Rounds audience="head" cycle={dept.head_cycle || 'half'} rs={hRounds} qs={hQuarters} />
      </section>}

      {importing && <PdfImport exams={exams.filter((x) => x.active)} onClose={() => setImporting(false)} />}
      {addS && <StageForm dept={dept} have={probation.map((x) => x.milestone_day)} onClose={() => setAddS(false)} onSaved={() => { setAddS(false); router.refresh(); }} />}
      {addQ && <QuarterForm dept={dept} audience={addQ} quarters={addQ === 'head' ? hQuarters : quarters} onClose={() => setAddQ(null)} onSaved={() => { setAddQ(null); router.refresh(); }} />}
      {rename && <RenameForm dept={dept} onClose={() => setRename(false)} onSaved={() => { setRename(false); router.refresh(); }} />}
    </>
  );
}

function RenameForm({ dept, onClose, onSaved }) {
  const [name, setName] = useState(dept.name);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <Modal title="เปลี่ยนชื่อแผนก" onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setErr('');
        try {
          const r = await api(`/api/admin/departments/${dept.id}`, 'PUT', { action: 'rename', name });
          if (r.employees) { setMsg(`เปลี่ยนชื่อแล้ว และอัปเดตแผนกของพนักงาน ${r.employees} คนให้ตรงกัน`); setTimeout(onSaved, 1200); } else onSaved();
        } catch (x) { setErr(x.message); }
      }}>
        <label className="f"><span>ชื่อแผนก</span><input type="text" value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></label>
        <p className="small muted">พนักงานที่บันทึกแผนกชื่อเดิมไว้ จะถูกเปลี่ยนเป็นชื่อใหม่ด้วย</p>
        {msg && <div className="alert ok small">{msg}</div>}
        {err && <div className="alert bad small">{err}</div>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>ยกเลิก</button>
          <button className="btn">บันทึก</button>
        </div>
      </form>
    </Modal>
  );
}

const FORMATS = ['ทฤษฎี', 'Present', 'Role Play', 'Q&A'];
function QuarterForm({ dept, quarters, onClose, onSaved, audience = 'staff' }) {
  const now = new Date();
  const taken = new Set(quarters.map((x) => x.milestone_day));
  // Suggest the next quarter that has no round yet.
  let y = now.getFullYear(), qn = Math.floor(now.getMonth() / 3) + 1;
  for (let i = 0; i < 12 && taken.has(100000 + y * 10 + qn); i++) { qn++; if (qn > 4) { qn = 1; y++; } }
  const [f, setF] = useState({ year: y, quarter: qn, date: '', format: '', mode: 'online' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={`เพิ่มไตรมาส${audience === 'head' ? 'หัวหน้าชั้นต้น' : ''} · ${dept.name}`} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setErr(''); setBusy(true);
        try { await api(`/api/admin/departments/${dept.id}`, 'PUT', { action: 'add_quarter', ...f, audience }); onSaved(); } catch (x) { setErr(x.message); setBusy(false); }
      }}>
        <div className="grid g2">
          <label className="f"><span>ปี (พ.ศ.)</span>
            <select value={f.year} onChange={set('year')}>{[0, 1, 2].map((k) => <option key={k} value={now.getFullYear() + k}>{now.getFullYear() + k + 543}</option>)}</select></label>
          <label className="f"><span>ไตรมาส</span>
            <select value={f.quarter} onChange={set('quarter')}>{[1, 2, 3, 4].map((k) => <option key={k} value={k}>ไตรมาส {k} ({['ม.ค.–มี.ค.', 'เม.ย.–มิ.ย.', 'ก.ค.–ก.ย.', 'ต.ค.–ธ.ค.'][k - 1]})</option>)}</select></label>
          <label className="f"><span>วันสอบ (ทั้งแผนก)</span><DateInput value={f.date} onChange={set('date')} /></label>
          <label className="f"><span>รูปแบบการประเมิน</span>
            <select value={f.mode} onChange={set('mode')}>
              <option value="online">ข้อสอบออนไลน์</option>
              <option value="hr">HR บันทึกผลเอง</option>
            </select></label>
        </div>
        <label className="f"><span>ชื่อรูปแบบ</span><input type="text" value={f.format} onChange={set('format')} placeholder="เช่น ทฤษฎี, Present, Role Play, Q&A" /></label>
        <div className="dchips">{FORMATS.map((t) => <button type="button" key={t} className="dchip" onClick={() => setF({ ...f, format: t, mode: t === 'ทฤษฎี' ? 'online' : 'hr' })}>{t}</button>)}</div>
        <p className="small muted">ยังไม่รู้วันสอบเว้นว่างไว้ก่อนได้ ระบบจะยังไม่ส่งจนกว่าจะตั้งวันสอบ (แก้ได้ในตั้งค่าชุดสอบ) · Present / Role Play ใช้ "HR บันทึกผลเอง" ไปก่อน ระหว่างศึกษาเรื่องอัดคลิป</p>
        {err && <div className="alert bad small">{err}</div>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>ยกเลิก</button>
          <button className="btn" disabled={busy}>{busy ? 'กำลังเพิ่ม…' : 'เพิ่มไตรมาส'}</button>
        </div>
      </form>
    </Modal>
  );
}

const STD = [1, 7, 14, 30, 60, 90, 119];
function StageForm({ dept, have, onClose, onSaved }) {
  const missing = STD.filter((d) => !have.includes(d));
  const [day, setDay] = useState(missing[0] ? String(missing[0]) : '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`เพิ่มด่านช่วงทดลองงาน · ${dept.name}`} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setErr(''); setBusy(true);
        try { await api(`/api/admin/departments/${dept.id}`, 'PUT', { action: 'add_stage', day }); onSaved(); } catch (x) { setErr(x.message); setBusy(false); }
      }}>
        {missing.length > 0 && (
          <>
            <div className="small muted" style={{ marginBottom: 6 }}>ด่านมาตรฐานที่แผนกนี้ยังไม่มี</div>
            <div className="dchips">{missing.map((d) => <button type="button" key={d} className={`dchip ${String(d) === day ? 'on' : ''}`} onClick={() => setDay(String(d))}>{d === 1 ? 'วันแรก' : `${d} วัน`}</button>)}</div>
          </>
        )}
        <label className="f"><span>หรือใส่จำนวนวันเอง (นับวันเริ่มงานเป็นวันที่ 1)</span>
          <input type="number" min="1" max="359" value={day} onChange={(e) => setDay(e.target.value)} placeholder="เช่น 45" required /></label>
        <p className="small muted">ระบบจะส่งแบบทดสอบก่อนครบ 1 วันเหมือนด่านอื่น ปรับได้ภายหลังในตั้งค่าชุดสอบ · วันแรก HR กดส่งเองตอนปฐมนิเทศ</p>
        {err && <div className="alert bad small">{err}</div>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>ยกเลิก</button>
          <button className="btn" disabled={busy || !day}>{busy ? 'กำลังเพิ่ม…' : 'เพิ่มด่าน'}</button>
        </div>
      </form>
    </Modal>
  );
}
