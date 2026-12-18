'use client';
import { WorkCalendar } from '@/lib/workcal';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, Modal, ImportBox, ActionButton } from '@/components/ui';
import PdfImport from './PdfImport';
import { stageName, stageLabel, isPeriodic } from '@/lib/stage';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

export default function ExamClient({ exam, dept, questions, holidays = [] }) {
  const router = useRouter();
  const [tab, setTab] = useState('all');
  const [edit, setEdit] = useState(null);
  const [settings, setSettings] = useState(false);
  const [importing, setImporting] = useState(false);
  const [pdf, setPdf] = useState(false);
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState(() => new Set());
  const [busy, setBusy] = useState('');
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const removeSelected = async (ids) => {
    if (!ids.length) return;
    if (!confirm(`ลบข้อสอบ ${ids.length} ข้อ?\n(ข้อที่เคยใช้สอบแล้ว ระบบจะปิดใช้งานแทนการลบ เพื่อเก็บผลสอบเดิม)`)) return;
    setBusy('bulk');
    try {
      const r = await api('/api/admin/questions/bulk', 'POST', { action: 'delete', ids });
      if (r.deactivated) alert(`ลบ ${r.deleted} ข้อ · ปิดใช้งาน ${r.deactivated} ข้อที่เคยใช้สอบแล้ว`);
      setSel(new Set()); router.refresh();
    } catch (e) { alert(e.message); }
    setBusy('');
  };
  const removeExam = async () => {
    if (!confirm(`ลบชุด "${exam.title}" และข้อสอบในคลังทั้งหมด ${questions.length} ข้อ?\nลบแล้วกู้คืนไม่ได้`)) return;
    setBusy('exam');
    try {
      const r = await api(`/api/admin/exams/${exam.id}`, 'DELETE');
      router.push(r.department_id ? `/admin/exams/d/${r.department_id}` : '/admin/exams');
    } catch (e) { alert(e.message); setBusy(''); }
  };

  const active = questions.filter((x) => x.active);
  const mc = active.filter((x) => x.qtype === 'mc').length;
  const es = active.filter((x) => x.qtype === 'essay').length;
  const shown = questions.filter((x) =>
    (tab === 'all' ? x.active : tab === 'off' ? !x.active : x.active && x.qtype === tab) &&
    (!search || x.body.toLowerCase().includes(search.toLowerCase())));

  return (
    <>
      <div className="topbar">
        <div>
          <div className="small"><Link href="/admin/exams">คลังข้อสอบ</Link>{dept && <> / <Link href={`/admin/exams/d/${dept.id}`}>{dept.name}</Link></>}</div>
          <h1>{exam.title}</h1>
          <div style={{ marginTop: 4 }}><span className="dept-tag">{exam.department || 'ไม่ระบุแผนก'} · {stageName(exam.milestone_day)}</span></div>
        </div>
        <div className="spacer" />
        <button className="btn ghost" disabled={!!busy} onClick={removeExam}>{busy === 'exam' ? 'กำลังลบ…' : 'ลบชุดนี้'}</button>
        <button className="btn ghost" onClick={() => setSettings(true)}>ตั้งค่าชุดสอบ</button>
        <button className="btn ghost" onClick={() => setPdf(true)}>นำเข้าไฟล์ (PDF / Excel)</button>
        <button className="btn" onClick={() => setEdit({ qtype: 'mc', body: '', choices: ['', '', '', ''], correct_index: 0, points: 1, guideline: '' })}>+ เพิ่มข้อสอบ</button>
      </div>

      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="stat"><div className="n">{isPeriodic(exam.milestone_day) || exam.count_mode !== 'work' ? stageLabel(exam.milestone_day) : `${exam.milestone_day} วันทำงาน`}</div><div className="l">{exam.auto_send === false ? 'HR กดส่งเองจากหน้าพนักงาน ทำให้เสร็จในวันนั้น' : <>ส่งก่อนครบ {exam.send_before_days} {exam.count_mode === 'work' ? 'วันทำงาน' : 'วัน'}{exam.send_before_days === exam.due_before_days ? ' ทำให้เสร็จในวันนั้น' : `, ส่งคำตอบก่อนครบ ${exam.due_before_days} วัน`} และ HR รายงานผู้บริหารวันที่ครบ</>}</div></div>
        <div className={`stat ${mc < exam.mc_count ? 'hl' : ''}`}><div className="n">{mc} <span className="muted" style={{ fontSize: 15 }}>/ สุ่ม {exam.mc_count}</span></div><div className="l">ข้อปรนัยในคลัง (ตรวจอัตโนมัติ)</div></div>
        <div className={`stat ${es < exam.essay_count ? 'hl' : ''}`}><div className="n">{es} <span className="muted" style={{ fontSize: 15 }}>/ สุ่ม {exam.essay_count}</span></div><div className="l">ข้ออัตนัยในคลัง (HR ตรวจ)</div></div>
        <div className="stat"><div className="n">{exam.pass_percent}%</div><div className="l">เกณฑ์ผ่าน{exam.time_limit_min ? ` · จำกัดเวลา ${exam.time_limit_min} นาที` : ' · ไม่จำกัดเวลา'}</div></div>
      </div>
      {!exam.active && <div className="alert warn">ชุดนี้ปิดใช้งานอยู่ ระบบจะไม่ส่งให้พนักงานอัตโนมัติ</div>}
      {(mc < exam.mc_count || es < exam.essay_count) && (
        <div className="alert warn">ข้อสอบในคลังน้อยกว่าจำนวนที่ต้องสุ่ม ระบบจะใช้เท่าที่มี และพนักงานอาจได้ชุดเดียวกัน — ควรเพิ่มให้มากกว่าจำนวนที่สุ่มหลายเท่า</div>
      )}

      <div className="card">
        <div className="tabs">
          {[['all', `ทั้งหมด (${active.length})`], ['mc', `ปรนัย (${mc})`], ['essay', `อัตนัย (${es})`], ['off', `ปิดใช้งาน (${questions.length - active.length})`]].map(([k, l]) => (
            <a key={k} href="#" className={tab === k ? 'on' : ''} onClick={(e) => { e.preventDefault(); setTab(k); }}>{l}</a>
          ))}
          <div style={{ flex: 1 }} />
          <input type="search" placeholder="ค้นหาคำถาม" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 240, marginBottom: 6 }} />
        </div>
        {shown.length > 0 && (
          <div className="bulkbar">
            <label className="small"><input type="checkbox" checked={shown.every((x) => sel.has(x.id))} onChange={(e) => setSel(e.target.checked ? new Set([...sel, ...shown.map((x) => x.id)]) : new Set([...sel].filter((id) => !shown.some((x) => x.id === id))))} /> เลือกทั้งหมดในหน้านี้ ({shown.length})</label>
            {sel.size > 0 && <button type="button" className="btn ghost sm danger" disabled={!!busy} onClick={() => removeSelected([...sel])}>{busy === 'bulk' ? 'กำลังลบ…' : `ลบที่เลือก ${sel.size} ข้อ`}</button>}
          </div>
        )}
        {shown.length === 0 && <div className="empty">ยังไม่มีข้อสอบ — กด “+ เพิ่มข้อสอบ” หรือ “นำเข้าไฟล์”</div>}
        {shown.map((x, i) => (
          <div key={x.id} className="qcard" style={x.active ? undefined : { opacity: 0.6 }}>
            <div className="meta">
              <input type="checkbox" className="qsel" checked={sel.has(x.id)} onChange={() => toggle(x.id)} aria-label={`เลือกข้อ ${i + 1}`} />
              <span className="muted small">#{i + 1}</span>
              <span className={`pill ${x.qtype === 'mc' ? 'sent' : 'submitted'}`}>{x.qtype === 'mc' ? 'ปรนัย' : 'อัตนัย'}</span>
              <span className="small muted">{x.points} คะแนน</span>
              {x.answered > 0 && <span className="small muted">· ใช้สอบแล้ว {x.answered} ครั้ง{x.qtype === 'mc' && ` · ตอบถูก ${Math.round((x.correct / x.answered) * 100)}%`}</span>}
              <div style={{ flex: 1 }} />
              <button className="btn ghost sm" onClick={() => setEdit({ ...x, choices: x.choices || ['', '', '', ''] })}>แก้ไข</button>
              {x.active
                ? <ActionButton url={`/api/admin/questions/${x.id}`} method="DELETE" confirm="ลบข้อนี้? (ถ้าเคยใช้สอบแล้ว ระบบจะปิดใช้งานแทนเพื่อเก็บผลสอบเดิม)">ลบ</ActionButton>
                : <ActionButton url={`/api/admin/questions/${x.id}`} method="PUT" data={{ action: 'toggle' }}>เปิดใช้งาน</ActionButton>}
            </div>
            <div style={{ whiteSpace: 'pre-wrap', fontWeight: 500 }}>{x.body}</div>
            {x.qtype === 'mc' ? (
              <ol type="1" style={{ listStyle: 'none', paddingLeft: 4 }}>
                {(x.choices || []).map((c, j) => <li key={j} className={j === x.correct_index ? 'correct' : ''}>{TH[j]}. {c} {j === x.correct_index && '✓'}</li>)}
              </ol>
            ) : x.guideline && <div className="small muted" style={{ marginTop: 6 }}>แนวคำตอบ: {x.guideline}</div>}
          </div>
        ))}
      </div>

      {edit && <QuestionForm q={edit} examId={exam.id} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); router.refresh(); }} />}
      {settings && <SettingsForm exam={exam} holidays={holidays} onClose={() => setSettings(false)} onSaved={() => { setSettings(false); router.refresh(); }} />}
      {pdf && <PdfImport exam={exam} onClose={() => setPdf(false)} />}
      {importing && (
        <Modal title="นำเข้าข้อสอบจาก Excel / CSV" onClose={() => setImporting(false)} wide>
          <ImportBox
            url="/api/admin/questions/import"
            extra={{ exam_id: exam.id }}
            templateName={`แบบฟอร์มข้อสอบ-${exam.milestone_day}วัน.xlsx`}
            templateRows={[
              { 'ประเภท': 'ปรนัย', 'คำถาม': 'บริษัทเริ่มงานกี่โมง', 'ตัวเลือกก': '07:30 น.', 'ตัวเลือกข': '08:00 น.', 'ตัวเลือกค': '08:30 น.', 'ตัวเลือกง': '09:00 น.', 'เฉลย': 'ข', 'คะแนน': 1, 'แนวคำตอบ': '' },
              { 'ประเภท': 'ปรนัย', 'คำถาม': 'หากเกิดเหตุเพลิงไหม้ สิ่งแรกที่ควรทำคืออะไร', 'ตัวเลือกก': 'เก็บของส่วนตัว', 'ตัวเลือกข': 'กดสัญญาณเตือนภัยและแจ้งหัวหน้า', 'ตัวเลือกค': 'ใช้ลิฟต์ลงชั้นล่าง', 'ตัวเลือกง': 'รอคำสั่งอยู่ที่โต๊ะ', 'เฉลย': 'ข', 'คะแนน': 1, 'แนวคำตอบ': '' },
              { 'ประเภท': 'อัตนัย', 'คำถาม': 'อธิบายขั้นตอนการลางานตามระเบียบบริษัท', 'ตัวเลือกก': '', 'ตัวเลือกข': '', 'ตัวเลือกค': '', 'ตัวเลือกง': '', 'เฉลย': '', 'คะแนน': 5, 'แนวคำตอบ': 'แจ้งหัวหน้าล่วงหน้า, ยื่นใบลาในระบบ, แนบใบรับรองแพทย์กรณีลาป่วยเกิน 3 วัน' },
            ]}
            help={<>คอลัมน์: <b>ประเภท</b> (ปรนัย/อัตนัย), <b>คำถาม</b>, <b>ตัวเลือกก–ตัวเลือกง</b> (สูงสุด ฉ), <b>เฉลย</b> (ก/ข/ค/ง หรือ 1–4), <b>คะแนน</b>, <b>แนวคำตอบ</b> (สำหรับอัตนัย ช่วย HR ตรวจ) · ข้อสอบจะถูกเพิ่มเข้าคลังของชุด {exam.milestone_day} วัน</>}
          />
          <div className="actions"><button className="btn ghost" onClick={() => setImporting(false)}>ปิด</button></div>
        </Modal>
      )}
    </>
  );
}

function QuestionForm({ q, examId, onClose, onSaved }) {
  const [f, setF] = useState(q);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const isNew = !q.id;
  const choices = f.choices || [];
  const setChoice = (i, v) => { const c = [...choices]; c[i] = v; setF({ ...f, choices: c }); };
  return (
    <Modal title={isNew ? 'เพิ่มข้อสอบ' : 'แก้ไขข้อสอบ'} onClose={onClose}>
      {!isNew && q.answered > 0 && <div className="alert warn small">ข้อนี้ใช้สอบไปแล้ว {q.answered} ครั้ง การแก้เฉลยจะไม่คำนวณคะแนนเดิมใหม่</div>}
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        const payload = { ...f, exam_id: examId, choices: f.qtype === 'mc' ? choices.map((c) => c.trim()).filter(Boolean) : null };
        if (f.qtype === 'mc') {
          // keep correct index aligned after blank choices are dropped
          const before = choices.slice(0, f.correct_index).filter((c) => !c.trim()).length;
          if (!choices[f.correct_index]?.trim()) { setErr('ตัวเลือกที่เป็นเฉลยต้องไม่ว่าง'); setBusy(false); return; }
          payload.correct_index = f.correct_index - before;
        }
        try {
          await api(isNew ? '/api/admin/questions' : `/api/admin/questions/${q.id}`, isNew ? 'POST' : 'PUT', payload);
          onSaved();
        } catch (x) { setErr(x.message); setBusy(false); }
      }}>
        <div className="row" style={{ marginBottom: 12 }}>
          {[['mc', 'ปรนัย (เลือกตอบ)'], ['essay', 'อัตนัย (เขียนตอบ)']].map(([k, l]) => (
            <label key={k} className={`btn ${f.qtype === k ? '' : 'ghost'} sm`}>
              <input type="radio" hidden checked={f.qtype === k} onChange={() => setF({ ...f, qtype: k, points: k === 'essay' && f.points === 1 ? 5 : f.points })} />{l}
            </label>
          ))}
        </div>
        <label className="f"><span>คำถาม *</span><textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required /></label>
        {f.qtype === 'mc' ? (
          <div className="f" style={{ marginBottom: 12 }}>
            <span className="small muted">ตัวเลือก (คลิกวงกลมเพื่อเลือกเฉลย)</span>
            {choices.map((c, i) => (
              <div key={i} className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }}>
                <input type="radio" name="correct" checked={f.correct_index === i} onChange={() => setF({ ...f, correct_index: i })} title="เฉลย" style={{ accentColor: 'var(--ok)' }} />
                <b style={{ width: 18 }}>{TH[i]}.</b>
                <input type="text" value={c} onChange={(e) => setChoice(i, e.target.value)} placeholder={`ตัวเลือก ${TH[i]}`} />
                {choices.length > 2 && <button type="button" className="btn ghost sm" onClick={() => {
                  const nc = choices.filter((_, j) => j !== i);
                  setF({ ...f, choices: nc, correct_index: f.correct_index === i ? 0 : f.correct_index > i ? f.correct_index - 1 : f.correct_index });
                }}>✕</button>}
              </div>
            ))}
            {choices.length < 6 && <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setF({ ...f, choices: [...choices, ''] })}>+ เพิ่มตัวเลือก</button>}
          </div>
        ) : (
          <label className="f"><span>แนวคำตอบ / เกณฑ์ให้คะแนน (เห็นเฉพาะ HR)</span><textarea value={f.guideline || ''} onChange={(e) => setF({ ...f, guideline: e.target.value })} /></label>
        )}
        <label className="f" style={{ maxWidth: 160 }}><span>คะแนน</span><input type="number" min="0.5" step="0.5" value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /></label>
        {err && <div className="alert bad">{err}</div>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>ยกเลิก</button>
          <button className="btn" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </form>
    </Modal>
  );
}

function SettingsForm({ exam, holidays, onClose, onSaved }) {
  const [f, setF] = useState({ ...exam, time_limit_min: exam.time_limit_min ?? '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={`ตั้งค่า ${stageName(exam.milestone_day)}`} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setErr('');
        try { await api(`/api/admin/exams/${exam.id}`, 'PUT', f); onSaved(); } catch (x) { setErr(x.message); }
      }}>
        <label className="f"><span>ชื่อชุดสอบ</span><input type="text" value={f.title} onChange={set('title')} required /></label>
        <label className="f"><span>คำอธิบาย (แสดงให้พนักงานเห็นก่อนเริ่มทำ)</span><textarea value={f.description || ''} onChange={set('description')} /></label>
        <div className="grid g2">
          <label className="f"><span>สุ่มข้อปรนัย (ข้อ)</span><input type="number" min="0" value={f.mc_count} onChange={set('mc_count')} /></label>
          <label className="f"><span>สุ่มข้ออัตนัย (ข้อ)</span><input type="number" min="0" value={f.essay_count} onChange={set('essay_count')} /></label>
          <label className="f"><span>เกณฑ์ผ่าน (%)</span><input type="number" min="0" max="100" value={f.pass_percent} onChange={set('pass_percent')} /></label>
          <label className="f"><span>วิธีส่ง</span>
            <select value={f.auto_send === false || f.auto_send === 'false' ? 'false' : 'true'} onChange={(e) => setF({ ...f, auto_send: e.target.value === 'true' })}>
              <option value="true">ส่งอัตโนมัติทาง LINE ตามวันที่</option>
              <option value="false">HR กดส่งเอง (เช่น วันปฐมนิเทศ)</option>
            </select></label>
          {!isPeriodic(exam.milestone_day) && <label className="f"><span>นับ {exam.milestone_day} วันแบบไหน</span>
            <select value={f.count_mode || 'calendar'} onChange={set('count_mode')}>
              <option value="calendar">นับทุกวัน รวมเสาร์–อาทิตย์และวันหยุด</option>
              <option value="work">นับเฉพาะวันทำงาน (ข้ามเสาร์–อาทิตย์และวันในเมนูวันหยุด)</option>
            </select></label>}
          <label className="f"><span>ส่งแบบทดสอบล่วงหน้า (วัน ก่อนวันครบ)</span><input type="number" min="0" value={f.send_before_days} onChange={set('send_before_days')} /></label>
          <label className="f"><span>กำหนดส่งคำตอบ (วัน ก่อนวันครบ)</span><input type="number" min="0" value={f.due_before_days} onChange={set('due_before_days')} /></label>
          <label className="f"><span>จำกัดเวลาทำ (นาที, เว้นว่าง = ไม่จำกัด)</span><input type="number" min="1" value={f.time_limit_min} onChange={set('time_limit_min')} /></label>
        </div>
        <Timeline milestone={exam.milestone_day} mode={f.count_mode || 'calendar'} send={Number(f.send_before_days)} due={Number(f.due_before_days)} holidays={holidays} />
        {err && <div className="alert bad">{err}</div>}
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          <ActionButton url={`/api/admin/exams/${exam.id}`} method="PUT" data={{ action: 'toggle' }} onDone={onClose}>{exam.active ? 'ปิดใช้งานชุดนี้' : 'เปิดใช้งานชุดนี้'}</ActionButton>
          <div className="row">
            <button type="button" className="btn ghost" onClick={onClose}>ยกเลิก</button>
            <button className="btn">บันทึก</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_D = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
function Timeline({ milestone, mode, send, due, holidays }) {
  // Worked example with a start date of Mon 26 Oct 2026 so HR can sanity-check the schedule.
  if (!Number.isFinite(send) || !Number.isFinite(due)) return null;
  const cal = new WorkCalendar(holidays);
  const p = cal.plan('2026-10-26', { milestone_day: milestone, count_mode: mode, send_before_days: send, due_before_days: due });
  const f = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return `${TH_D[d.getUTCDay()]} ${d.getUTCDate()} ${TH_M[d.getUTCMonth()]}`; };
  return (
    <div className="alert info small">
      ตัวอย่าง: เริ่มงานจันทร์ 26 ต.ค. (วันที่ 1) → ส่งแบบทดสอบเช้า <b>{f(p.send)}</b> → {p.send === p.due ? <>ต้องทำให้เสร็จ<b>ในวันเดียวกัน</b></> : <>ต้องส่งคำตอบภายใน <b>{f(p.due)}</b></>} → HR ตรวจ → รายงานผู้บริหาร <b>{f(p.report)}</b> (ครบ {isPeriodic(milestone) || mode !== 'work' ? stageLabel(milestone) : `${milestone} วันทำงาน`}){isPeriodic(milestone) && p.report.slice(0, 4) !== '2026' && <> ปี {Number(p.report.slice(0, 4)) + 543}</>}
    </div>
  );
}
