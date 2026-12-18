'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, Modal } from '@/components/ui';
import { stageLabel, isPeriodic } from '@/lib/stage';
import PdfImport from '../../[id]/PdfImport';

function StageCard({ x }) {
  const total = x.mc + x.es;
  const short = x.mc < x.mc_count || x.es < x.essay_count;
  let pill = <span className="pill ok">พร้อมใช้</span>;
  if (!x.active) pill = <span className="pill">ปิดใช้งาน</span>;
  else if (!total) pill = <span className="pill bad">ยังไม่มีข้อสอบ</span>;
  else if (short) pill = <span className="pill warn">ข้อยังน้อย</span>;
  return (
    <Link href={`/admin/exams/${x.id}`} className="stage-card" style={{ opacity: x.active ? 1 : 0.55 }}>
      <div className="stage-top"><span className="stage-day">{stageLabel(x.milestone_day)}</span>{pill}</div>
      <div className="stage-title">{x.title}</div>
      <div className="small muted">
        ในคลัง ปรนัย {x.mc} · อัตนัย {x.es} ข้อ<br />
        สุ่มต่อคน {x.mc_count} + {x.essay_count} ข้อ{x.auto_send === false ? ' · HR กดส่งเอง' : ''}{x.given ? ` · ส่งแล้ว ${x.given} คน` : ''}
      </div>
    </Link>
  );
}

export default function DeptClient({ dept, exams, staff }) {
  const router = useRouter();
  const [importing, setImporting] = useState(false);
  const [rename, setRename] = useState(false);
  const [busy, setBusy] = useState('');
  const probation = exams.filter((x) => !isPeriodic(x.milestone_day));
  const rounds = exams.filter((x) => isPeriodic(x.milestone_day));

  const act = async (what) => {
    setBusy(what);
    try {
      if (what === 'round') { await api(`/api/admin/departments/${dept.id}`, 'PUT', { action: 'add_round' }); router.refresh(); }
      if (what === 'delete') {
        if (!confirm(`ลบแผนก "${dept.name}" พร้อมข้อสอบทุกด่านในคลังของแผนกนี้?`)) { setBusy(''); return; }
        await api(`/api/admin/departments/${dept.id}`, 'DELETE');
        router.push('/admin/exams'); return;
      }
    } catch (e) { alert(e.message); }
    setBusy('');
  };

  return (
    <>
      <div className="topbar">
        <div>
          <div className="small"><Link href="/admin/exams">คลังข้อสอบ</Link> /</div>
          <h1>{dept.name}</h1>
          <div className="small muted">พนักงานในแผนก {staff} คน</div>
        </div>
        <div className="spacer" />
        <button type="button" className="btn ghost" onClick={() => setRename(true)}>เปลี่ยนชื่อ</button>
        <button type="button" className="btn ghost" disabled={!!busy} onClick={() => act('delete')}>ลบแผนก</button>
        <button type="button" className="btn" onClick={() => setImporting(true)}>นำเข้าข้อสอบ (หลายไฟล์ได้)</button>
      </div>

      <section className="exam-group">
        <h2 className="exam-group-h">ช่วงทดลองงาน <span className="muted small">วันแรก – 119 วัน</span></h2>
        <div className="stage-grid">{probation.map((x) => <StageCard key={x.id} x={x} />)}</div>
      </section>

      <section className="exam-group">
        <h2 className="exam-group-h">
          พนักงานประจำ <span className="muted small">สอบเมื่อครบ 1 ปี แล้วทุก 6 เดือน · แต่ละรอบมีคลังของตัวเอง</span>
          <span className="spacer" />
          <button type="button" className="btn ghost sm" disabled={!!busy} onClick={() => act('round')}>{busy === 'round' ? 'กำลังเพิ่ม…' : '+ เพิ่มรอบถัดไป'}</button>
        </h2>
        {rounds.length ? <div className="stage-grid">{rounds.map((x) => <StageCard key={x.id} x={x} />)}</div>
          : <div className="card small muted">ยังไม่มีรอบประเมิน กด + เพิ่มรอบถัดไป</div>}
        <p className="small muted" style={{ marginTop: 8 }}>ถ้าถึงรอบของพนักงานแล้วแผนกยังไม่มีข้อสอบรอบนั้น ระบบจะไม่ส่ง และจะเตือนในหน้าภาพรวมล่วงหน้า 30 วัน</p>
      </section>

      {importing && <PdfImport exams={exams.filter((x) => x.active)} onClose={() => setImporting(false)} />}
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
        <label className="f"><span>ชื่อแผนก</span><input value={name} onChange={(e) => setName(e.target.value)} required autoFocus /></label>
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
