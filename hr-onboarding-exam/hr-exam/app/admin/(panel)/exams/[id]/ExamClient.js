'use client';
import { WorkCalendar } from '@/lib/workcal';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, Modal, ImportBox, ActionButton } from '@/components/ui';
import PdfImport from './PdfImport';
import QuestionForm from './QuestionForm';
import { Item } from '@/components/QTypes';
import { parseSelect } from '@/lib/qselect';
import { QTYPES } from '@/lib/stage';
import { refersToChoices, choiceNote } from '@/lib/choiceref';
import { suggestLinks } from '@/lib/qrefs';
import { stageName, stageLabel, isPeriodic } from '@/lib/stage';
import DateInput from '@/components/DateInput';

const TH = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ'];

const thD = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${Number(d)}/${Number(m)}/${Number(y) + 543}`; };

export default function ExamClient({ exam, dept, questions, holidays = [], roster = null, grader = 'ฝ่าย HR' }) {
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

  // Answers picked here for questions imported without one (saved straight away, shown at once).
  const [setAns, setSetAns] = useState({});
  const qs = questions.map((x) => (setAns[x.id] !== undefined ? { ...x, correct_index: setAns[x.id] } : x));
  // bank number = position among active questions in bank order; locked questions keep it on every paper
  const bankNo = Object.fromEntries(qs.filter((x) => x.active).map((x, i) => [x.id, i + 1]));
  // links between questions: saved ones, and ones the text suggests but are not saved yet
  const activeQs = qs.filter((x) => x.active);
  const referenced = new Set(activeQs.flatMap((x) => (x.refs || []).map((r) => r.id)));
  const sugg = suggestLinks(activeQs);
  const unlinked = activeQs.filter((x) => sugg[x.id] && !x.refs?.length && !x.refs_off);
  const noOf = (id) => bankNo[id] || '?';
  const isPending = (x) => x.qtype === 'mc' && (x.correct_index === null || x.correct_index === undefined);
  const active = qs.filter((x) => x.active);
  const pendingN = active.filter(isPending).length;
  const pickAnswer = async (x, j) => {
    setSetAns((m) => ({ ...m, [x.id]: j }));
    try { await api(`/api/admin/questions/${x.id}`, 'PATCH', { correct_index: j }); }
    catch (e) { setSetAns((m) => { const n = { ...m }; delete n[x.id]; return n; }); alert(e.message); }
  };
  const auto = (x) => !!QTYPES[x.qtype]?.auto;
  const mc = active.filter(auto).length;
  const es = active.filter((x) => !auto(x)).length;
  const shown = qs.filter((x) =>
    (tab === 'all' ? x.active : tab === 'off' ? !x.active : tab === 'pending' ? x.active && (isPending(x) || setAns[x.id] !== undefined) : x.active && (tab === 'mc' ? auto(x) : !auto(x))) &&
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
        {exam.mode !== 'hr' && <ActionButton url={`/api/admin/exams/${exam.id}`} method="PUT" data={{ action: 'rescore' }} className="btn ghost"
          confirm="คำนวณคะแนนข้อเลือกตอบใหม่ตามเฉลยปัจจุบัน?\n\nใช้กับทุกคนที่ส่งคำตอบชุดนี้แล้ว คะแนนรวมและผลผ่าน/ไม่ผ่านจะเปลี่ยนตาม (ข้อเขียนไม่เปลี่ยน)" done="คำนวณคะแนนใหม่แล้ว">คำนวณคะแนนใหม่</ActionButton>}
        <button className="btn ghost" onClick={() => setSettings(true)}>ตั้งค่าชุดสอบ</button>
        {exam.mode !== 'hr' && <button className="btn ghost" onClick={() => setPdf(true)}>นำเข้าไฟล์ (Word / PDF / Excel)</button>}
        {exam.mode !== 'hr' && <button className="btn" onClick={() => setEdit({ qtype: 'mc', body: '', choices: ['', '', '', ''], correct_index: 0, points: 1, guideline: '' })}>+ เพิ่มข้อสอบ</button>}
      </div>

      {exam.mode !== 'hr' && exam.shuffle !== false && unlinked.length > 0 && (
        <div className="alert warn small row" style={{ alignItems: 'center' }}>
          <span style={{ flex: 1 }}>🔗 พบ {unlinked.length} ข้อที่โจทย์อ้างถึงข้ออื่น (เช่น "จากข้อ {sugg[unlinked[0].id][0].n}") แต่ยังไม่ได้ผูก · ผูกแล้ว ข้อที่เกี่ยวข้องกันจะอยู่ติดกันเสมอ และเลขข้อในโจทย์ปรับให้ตรงกับที่พนักงานแต่ละคนเห็น</span>
          <ActionButton url={`/api/admin/exams/${exam.id}`} method="PUT" data={{ action: 'autolink' }} className="btn sm">ผูกให้อัตโนมัติ</ActionButton>
        </div>
      )}
      {exam.mode !== 'hr' && pendingN > 0 && tab !== 'pending' && (
        <div className="alert warn small">
          มีข้อสอบ <b>{pendingN} ข้อ</b> ที่ยังไม่มีเฉลย พนักงานสอบได้ตามปกติ แต่คะแนนจะรอจนกว่าจะเลือกเฉลย{' '}
          <a href="#" onClick={(e) => { e.preventDefault(); setTab('pending'); }}>เลือกเฉลยตอนนี้ →</a>
        </div>
      )}
      {exam.mode === 'hr' ? <HrResults exam={exam} roster={roster || []} /> : (<>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="stat"><div className="n">{isPeriodic(exam.milestone_day) || exam.count_mode !== 'work' ? stageLabel(exam.milestone_day) : `${exam.milestone_day} วันทำงาน`}</div><div className="l">{exam.auto_send === false ? 'HR กดส่งเองจากหน้าพนักงาน ทำให้เสร็จในวันนั้น' : <>ส่งก่อนครบ {exam.send_before_days} {exam.count_mode === 'work' ? 'วันทำงาน' : 'วัน'}{exam.send_before_days === exam.due_before_days ? ' ทำให้เสร็จในวันนั้น' : `, ส่งคำตอบก่อนครบ ${exam.due_before_days} วัน`} และ HR รายงานผู้บริหารวันที่ครบ</>}</div></div>
        {exam.draw_all !== false ? (
          <div className="stat"><div className="n">{mc + es - pendingN} <span className="muted" style={{ fontSize: 15 }}>ข้อ</span></div><div className="l">ทำทุกข้อ · {exam.shuffle === false ? 'เรียงข้อตามคลัง เหมือนกันทุกคน' : 'สลับลำดับให้แต่ละคน'}<br />ระบบตรวจ {mc - pendingN} · {grader === 'ฝ่าย HR' ? 'HR' : grader} ตรวจ {es}{pendingN ? ` · รอเฉลย ${pendingN}` : ''}</div></div>
        ) : (
          <div className={`stat ${mc < exam.mc_count || es < exam.essay_count ? 'hl' : ''}`}><div className="n">{mc + es} <span className="muted" style={{ fontSize: 15 }}>/ สุ่ม {exam.mc_count + exam.essay_count}</span></div><div className="l">ในคลัง · สุ่มระบบตรวจ {exam.mc_count} · {grader === 'ฝ่าย HR' ? 'HR' : grader} ตรวจ {exam.essay_count} ข้อ</div></div>
        )}
        <div className={`stat ${exam.time_limit_min ? '' : ''}`}><div className="n">{exam.time_limit_min ? <>{exam.time_limit_min} <span className="muted" style={{ fontSize: 15 }}>นาที</span></> : 'ไม่จำกัด'}</div><div className="l">⏱ เวลาทำข้อสอบ · ครบเวลาระบบส่งให้อัตโนมัติ<br />{(exam.open_time || exam.close_time || exam.close_date) && <><b>🗓 สอบได้ {exam.milestone_day >= 100000 && exam.exam_date ? `${thD(exam.exam_date)} ` : ''}{exam.open_time || 'ทั้งวัน'}{' – '}{exam.close_date ? `${thD(exam.close_date)} ` : ''}{exam.close_time || 'สิ้นวัน'}</b><br /></>}<a href="#" onClick={(e) => { e.preventDefault(); setSettings(true); }}>ตั้งเวลา</a></div></div>
        <div className="stat"><div className="n">{exam.pass_percent}%</div><div className="l">เกณฑ์ผ่าน</div></div>
      </div>
      {!exam.active && <div className="alert warn">ชุดนี้ปิดใช้งานอยู่ ระบบจะไม่ส่งให้พนักงานอัตโนมัติ</div>}
      {exam.draw_all === false && (mc < exam.mc_count || es < exam.essay_count) && (
        <div className="alert warn">ข้อสอบในคลังน้อยกว่าจำนวนที่ต้องสุ่ม ระบบจะใช้เท่าที่มี และพนักงานอาจได้ชุดเดียวกัน — ควรเพิ่มให้มากกว่าจำนวนที่สุ่มหลายเท่า</div>
      )}

      <div className="card">
        <div className="tabs">
          {[['all', `ทั้งหมด (${active.length})`], ['mc', `ระบบตรวจ (${mc})`], ['essay', `${grader === 'ฝ่าย HR' ? 'HR' : grader} ตรวจ (${es})`], ...(pendingN || tab === 'pending' ? [['pending', `รอเฉลย (${pendingN})`]] : []), ['off', `ปิดใช้งาน (${questions.length - active.length})`]].map(([k, l]) => (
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
              <span className={`pill ${QTYPES[x.qtype]?.auto ? 'sent' : 'submitted'}`}>{QTYPES[x.qtype]?.label || x.qtype}</span>
              {isPending(x) && <span className="pill warn">รอเฉลย</span>}
              {x.qtype === 'mc' && x.active && exam.shuffle !== false && choiceNote(x, referenced.has(x.id)) && (
                <span className="pill pending" title="ตัวเลือกที่อ้างถึงตัวเลือกอื่น เช่น ข้อ ก ง ถูก หรือ ถูกทุกข้อ จะไม่ถูกสลับจนความหมายเปลี่ยน">{choiceNote(x, referenced.has(x.id))}</span>)}
              {x.active && x.refs?.length > 0 && (
                <span className="pill info" title="ข้อที่เกี่ยวข้องกันจะอยู่ติดกัน และเลขข้อในโจทย์จะเปลี่ยนเป็นเลขที่พนักงานคนนั้นเห็น">🔗 อ้างถึงข้อ {x.refs.map((r) => noOf(r.id)).join(', ')} · ผูกแล้ว</span>)}
              {x.active && !x.refs?.length && referenced.has(x.id) && <span className="pill info">🔗 ข้ออื่นอ้างถึงข้อนี้</span>}
              {x.active && !x.refs?.length && !x.refs_off && sugg[x.id] && <span className="pill warn">🔗 อาจอ้างถึงข้อ {sugg[x.id].map((r) => r.n).join(', ')} · ยังไม่ผูก</span>}
              {x.pin && x.active && exam.shuffle !== false && <span className="pill info" title="ทุกคนเห็นข้อนี้เป็นข้อเดียวกันเสมอ ข้ออื่นยังสลับ">📌 ล็อกไว้ที่ข้อ {bankNo[x.id]}</span>}
              <span className="small muted">{x.points} คะแนน</span>
              {x.answered > 0 && <span className="small muted">· ใช้สอบแล้ว {x.answered} ครั้ง{x.qtype === 'mc' && ` · ตอบถูก ${Math.round((x.correct / x.answered) * 100)}%`}</span>}
              <div style={{ flex: 1 }} />
              {x.active && (x.refs?.length > 0 || (!x.refs_off && sugg[x.id])) && <ActionButton url={`/api/admin/questions/${x.id}`} method="PUT" data={{ action: 'refs_off' }} className="btn ghost sm" title="เช่น ระเบียบ ข้อ 5 ไม่ได้หมายถึงข้อสอบ">ไม่ใช่การอ้างถึงข้อสอบ</ActionButton>}
              {x.qtype === 'mc' && x.active && exam.shuffle !== false && !refersToChoices(x.choices, x.body) && <ActionButton url={`/api/admin/questions/${x.id}`} method="PUT" data={{ action: 'fixchoices' }} className="btn ghost sm">{x.fixed_choices ? 'ให้สลับตัวเลือก' : 'ไม่สลับตัวเลือก'}</ActionButton>}
              {x.active && exam.shuffle !== false && <ActionButton url={`/api/admin/questions/${x.id}`} method="PUT" data={{ action: 'pin' }} className="btn ghost sm" title="ใช้กับข้อที่ข้ออื่นอ้างถึง เช่น จากข้อ 12">{x.pin ? 'ปลดล็อกตำแหน่ง' : `📌 ล็อกเป็นข้อ ${bankNo[x.id]}`}</ActionButton>}
              <button className="btn ghost sm" onClick={() => setEdit({ ...x, choices: x.choices || ['', '', '', ''] })}>แก้ไข</button>
              {x.active
                ? <ActionButton url={`/api/admin/questions/${x.id}`} method="DELETE" confirm="ลบข้อนี้? (ถ้าเคยใช้สอบแล้ว ระบบจะปิดใช้งานแทนเพื่อเก็บผลสอบเดิม)">ลบ</ActionButton>
                : <ActionButton url={`/api/admin/questions/${x.id}`} method="PUT" data={{ action: 'toggle' }}>เปิดใช้งาน</ActionButton>}
            </div>
            <div style={{ whiteSpace: 'pre-wrap', fontWeight: 500 }}>{x.body}</div>
            {x.media?.img && <img className="q-thumb" src={x.media.img} alt="" />}
            {x.qtype === 'mc' && (isPending(x) || (tab === 'pending' && setAns[x.id] !== undefined)) ? (
              <div className="pend">
                <div className="small pend-h">{isPending(x) ? `⚠ ยังไม่มีเฉลย แตะตัวเลือกที่ถูก${x.waiting ? ` · มี ${x.waiting} คนทำข้อนี้แล้ว ระบบจะคิดคะแนนให้ทันทีที่เลือก` : ''}` : '✓ บันทึกเฉลยแล้ว แตะตัวอื่นเพื่อเปลี่ยนได้'}</div>
                {(x.choices || []).map((c, j) => (
                  <button key={j} type="button" className={`pend-c ${x.correct_index === j ? 'on' : ''}`} onClick={() => pickAnswer(x, j)}>
                    <b>{TH[j]}.</b> <Item v={c} className="q-mini" />{x.correct_index === j && <span className="pend-ok">✓ เฉลย</span>}
                  </button>
                ))}
              </div>
            ) : x.qtype === 'mc' ? (
              <ol type="1" style={{ listStyle: 'none', paddingLeft: 4 }}>
                {(x.choices || []).map((c, j) => <li key={j} className={j === x.correct_index ? 'correct' : ''}>{TH[j]}. <Item v={c} className="q-mini" /> {j === x.correct_index && '✓'}</li>)}
              </ol>
            ) : x.qtype === 'match' ? (
              <ul className="q-pairs">{(x.extra?.pairs || []).map((p, j) => <li key={j}><Item v={p.l} className="q-mini" /> ↔ <Item v={p.r} className="q-mini" /></li>)}</ul>
            ) : x.qtype === 'select' ? (
              <p className="q-sel">{parseSelect(x.extra?.text).map((sg, j) => (sg.sel ? <u key={j} className={sg.ok ? 'ok' : ''}>{sg.t}</u> : <span key={j}>{sg.t}</span>))}</p>
            ) : x.guideline && <div className="small muted" style={{ marginTop: 6 }}>แนวคำตอบ: {x.guideline}</div>}
          </div>
        ))}
      </div>
      </>)}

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
            help={<>คอลัมน์: <b>ประเภท</b> (ปรนัย/อัตนัย), <b>คำถาม</b>, <b>ตัวเลือกก–ตัวเลือกง</b> (สูงสุด ฉ), <b>เฉลย</b> (ก/ข/ค/ง หรือ 1–4), <b>คะแนน</b>, <b>แนวคำตอบ</b> (สำหรับอัตนัย ช่วยผู้ตรวจให้คะแนน) · ข้อสอบจะถูกเพิ่มเข้าคลังของชุด {exam.milestone_day} วัน</>}
          />
          <div className="actions"><button className="btn ghost" onClick={() => setImporting(false)}>ปิด</button></div>
        </Modal>
      )}
    </>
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
        <div className="grid g2">
          <label className="f"><span>รูปแบบการประเมิน</span>
            <select value={f.mode || 'online'} onChange={set('mode')}>
              <option value="online">ข้อสอบออนไลน์ (พนักงานทำในเว็บ)</option>
              <option value="hr">HR บันทึกผลเอง (เช่น Q&A, Present, Role Play)</option>
            </select></label>
          <label className="f"><span>ชื่อรูปแบบ (ไม่บังคับ)</span><input type="text" value={f.format || ''} onChange={set('format')} placeholder="เช่น ทฤษฎี, Present, Role Play, Q&A" /></label>
          {exam.milestone_day >= 100000 && (f.mode || 'online') === 'hr' && <label className="f"><span>วันสอบ (ทั้งแผนก)</span><DateInput value={f.exam_date || ''} onChange={set('exam_date')} /></label>}
          {(f.mode || 'online') === 'hr' && <label className="f"><span>คะแนนเต็ม</span><input type="number" min="1" value={f.full_score ?? 100} onChange={set('full_score')} /></label>}
        </div>
        <label className="f"><span>คำอธิบาย (แสดงให้พนักงานเห็นก่อนเริ่มทำ)</span><textarea value={f.description || ''} onChange={set('description')} /></label>
        <div className="grid g2">
          <label className="f" style={{ gridColumn: '1 / -1' }}><span>จำนวนข้อที่ให้ทำ</span>
            <select value={f.draw_all === false || f.draw_all === 'false' ? 'false' : 'true'} onChange={(e) => setF({ ...f, draw_all: e.target.value === 'true' })}>
              <option value="true">ทำทุกข้อในคลัง</option>
              <option value="false">สุ่มมาบางข้อ · กำหนดจำนวนเอง</option>
            </select></label>
          {(f.draw_all === false || f.draw_all === 'false') && <>
            <label className="f"><span>สุ่มข้อที่ระบบตรวจ (ข้อ)</span><input type="number" min="0" value={f.mc_count} onChange={set('mc_count')} /></label>
            <label className="f"><span>สุ่มข้อเขียน ({grader === 'ฝ่าย HR' ? 'HR' : grader} ตรวจ) (ข้อ)</span><input type="number" min="0" value={f.essay_count} onChange={set('essay_count')} /></label>
          </>}
          <label className="f" style={{ gridColumn: '1 / -1' }}><span>ลำดับข้อ</span>
            <select value={f.shuffle === false || f.shuffle === 'false' ? 'false' : 'true'} onChange={(e) => setF({ ...f, shuffle: e.target.value === 'true' })}>
              <option value="true">สลับลำดับข้อและตัวเลือกให้แต่ละคน (กันลอกกัน)</option>
              <option value="false">เรียงตามคลัง ข้อ 1, 2, 3… เหมือนกันทุกคน (ใช้เมื่อมีข้อที่อ้างถึงข้ออื่น เช่น "จากข้อ 12")</option>
            </select>
            {(f.shuffle === false || f.shuffle === 'false') && <span className="small muted">เลขข้อที่พนักงานเห็นตรงกับเลข # ในคลังข้อสอบ (แท็บทั้งหมด) ตัวเลือกเรียงตามที่ใส่ไว้ ข้อสอบที่ส่งไปแล้วแต่ยังไม่ส่งคำตอบจะเรียงใหม่ให้ด้วย{(f.draw_all === false || f.draw_all === 'false') ? ' · ถ้าสุ่มมาบางข้อ เลขข้ออาจไม่ตรงกับคลัง' : ''}</span>}
          </label>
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
              {exam.milestone_day % 30 === 0 && <option value="month">นับครบ {exam.milestone_day / 30} เดือน แล้วถอย 1 วัน (นัดประเมินวันนั้น)</option>}
            </select></label>}
          <label className="f"><span>ส่งแบบทดสอบล่วงหน้า (วัน ก่อนวันครบ)</span><input type="number" min="0" value={f.send_before_days} onChange={set('send_before_days')} /></label>
          <label className="f"><span>กำหนดส่งคำตอบ (วัน ก่อนวันครบ)</span><input type="number" min="0" value={f.due_before_days} onChange={set('due_before_days')} /></label>
          <label className="f"><span>⏱ เวลาทำข้อสอบ (นาที · เว้นว่าง = ไม่จำกัด)</span><input type="number" min="1" max="600" value={f.time_limit_min} onChange={set('time_limit_min')} placeholder="เช่น 30" /></label>
          {(f.mode || 'online') === 'online' && (
            <fieldset className="window-box" style={{ gridColumn: '1 / -1' }}>
              <legend>🗓 ช่วงเวลาสอบ</legend>
              <div className={`grid ${exam.milestone_day >= 100000 ? 'g4' : 'g2'}`}>
                {exam.milestone_day >= 100000 && <label className="f"><span>เริ่มวันที่</span><DateInput value={f.exam_date || ''} onChange={set('exam_date')} /></label>}
                <label className="f"><span>เริ่มสอบได้ตั้งแต่เวลา</span><input type="time" value={f.open_time || ''} onChange={set('open_time')} /></label>
                {exam.milestone_day >= 100000 && <label className="f"><span>ถึงวันที่</span><DateInput value={f.close_date ? String(f.close_date).slice(0, 10) : ''} onChange={set('close_date')} /></label>}
                <label className="f"><span>ปิดรับคำตอบเวลา</span><input type="time" value={f.close_time || ''} onChange={set('close_time')} /></label>
              </div>
              <p className="small muted" style={{ margin: '4px 0 0' }}>
                {exam.milestone_day >= 100000
                  ? <>พนักงานเริ่มทำได้ {f.exam_date ? thD(f.exam_date) : 'วันสอบ'} {f.open_time ? `เวลา ${f.open_time} น.` : '(ทั้งวัน)'} และต้องส่งภายใน {f.close_date ? thD(f.close_date) : f.exam_date ? thD(f.exam_date) : 'วันสอบ'} {f.close_time ? `เวลา ${f.close_time} น.` : '(สิ้นวัน)'}</>
                  : <>เริ่มทำได้ตั้งแต่วันที่ได้รับลิงก์ {f.open_time ? `เวลา ${f.open_time} น.` : '(ทั้งวัน)'} และต้องส่งภายในวันกำหนดส่ง {f.close_time ? `เวลา ${f.close_time} น.` : '(สิ้นวัน)'}</>}
                {' '}· เว้นว่าง = ไม่จำกัดเวลา{f.close_time ? ' · หลังเวลาปิด ลิงก์จะเปิดไม่ได้ และคนที่ทำค้างอยู่ระบบจะส่งคำตอบให้อัตโนมัติ' : ''}
              </p>
            </fieldset>
          )}
        </div>
        <Timeline milestone={exam.milestone_day} examOn={f.exam_date ? String(f.exam_date).slice(0, 10) : null} mode={f.count_mode || 'calendar'} send={Number(f.send_before_days)} due={Number(f.due_before_days)} holidays={holidays} />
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
function Timeline({ milestone, examOn, mode, send, due, holidays }) {
  // Worked example with a start date of Mon 26 Oct 2026 so HR can sanity-check the schedule.
  if (!Number.isFinite(send) || !Number.isFinite(due)) return null;
  const cal = new WorkCalendar(holidays);
  let p = null;
  try { p = cal.plan('2026-10-26', { milestone_day: milestone, exam_on: examOn, count_mode: mode, send_before_days: send, due_before_days: due }); } catch { p = null; }
  if (!p) {
    return (
      <div className="alert info small">
        {Number(milestone) >= 100000
          ? 'รอบทุก 3 เดือนยังไม่ได้ตั้งวันสอบของแผนก · ใส่ "วันสอบ (ทั้งแผนก)" ด้านบนแล้วบันทึก ระบบจะส่งแบบทดสอบในวันนั้นและรายงานวันถัดไป'
          : 'ยังคำนวณตัวอย่างวันส่งไม่ได้ ตรวจค่าที่กรอกอีกครั้ง'}
      </div>
    );
  }
  const f = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return `${TH_D[d.getUTCDay()]} ${d.getUTCDate()} ${TH_M[d.getUTCMonth()]}`; };
  if (Number(milestone) >= 100000) return (
    <div className="alert info small">
      วันสอบ <b>{f(p.send)}</b>: ระบบส่งแบบทดสอบให้พนักงานแผนกนี้ที่ผ่านทดลองงานแล้วทุกคนตอนเช้า → ทำให้เสร็จในวันนั้น → ตรวจข้อเขียนและ HR ยืนยัน → รายงานผู้บริหาร <b>{f(p.report)}</b>
    </div>
  );
  if (mode === 'month') return (
    <div className="alert info small">
      ตัวอย่าง: เริ่มงาน 26 ต.ค. → ส่งแบบทดสอบเช้า <b>{f(p.send)}</b> {p.send === p.due ? <>ทำให้เสร็จ<b>ในวันนั้น</b></> : <>ส่งคำตอบภายใน <b>{f(p.due)}</b></>} → <b>{f(p.grade)}</b> ผู้ตรวจตรวจข้อเขียนให้เสร็จ และแจ้งนัดพนักงานทาง LINE → <b>{f(p.appt)}</b> นัดประเมิน (เวลาตั้งที่เมนูตั้งค่า) และรายงานผู้บริหาร
    </div>
  );
  return (
    <div className="alert info small">
      ตัวอย่าง: เริ่มงานจันทร์ 26 ต.ค. (วันที่ 1) → ส่งแบบทดสอบเช้า <b>{f(p.send)}</b> → {p.send === p.due ? <>ต้องทำให้เสร็จ<b>ในวันเดียวกัน</b></> : <>ต้องส่งคำตอบภายใน <b>{f(p.due)}</b></>} → ตรวจข้อเขียนและ HR ยืนยัน → รายงานผู้บริหาร <b>{f(p.report)}</b> (ครบ {isPeriodic(milestone) || mode !== 'work' ? stageLabel(milestone) : `${milestone} วันทำงาน`}){isPeriodic(milestone) && p.report.slice(0, 4) !== '2026' && <> ปี {Number(p.report.slice(0, 4)) + 543}</>}
    </div>
  );
}

/** Score sheet for assessments HR runs in person (Q&A, Present, Role Play …). */
function HrResults({ exam, roster }) {
  const router = useRouter();
  const full = Number(exam.full_score) || 100;
  const [rows, setRows] = useState(() => roster.map((r) => ({ ...r, score: r.score ?? '', note: r.note || '' })));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const upd = (id, k, v) => setRows((xs) => xs.map((x) => (x.id === id ? { ...x, [k]: v } : x)));
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api(`/api/admin/exams/${exam.id}/results`, 'POST', { rows: rows.filter((x) => x.score !== '' && x.score !== null).map((x) => ({ employee_id: x.id, score: x.score, note: x.note })) });
      setMsg({ ok: true, text: `บันทึกผลแล้ว ${r.saved} คน ผลจะเข้ารายงานผู้บริหารของรอบนี้` });
      router.refresh();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };
  const done = rows.filter((x) => x.score !== '' && x.score !== null).length;
  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0 }}>บันทึกผลการประเมิน{exam.format ? ` · ${exam.format}` : ''}</h2>
        <span className="muted small">{exam.exam_date ? `วันสอบ ${exam.exam_date.split('-').reverse().map((v, i) => (i === 2 ? Number(v) + 543 : v)).join('/')} · ` : ''}คะแนนเต็ม {full} · ผ่าน {exam.pass_percent}% · บันทึกแล้ว {done}/{rows.length} คน</span>
      </div>
      <p className="small muted">HR ประเมินกับพนักงานโดยตรง แล้วกรอกคะแนนและสรุปผลที่นี่ ระบบคิดผ่าน/ไม่ผ่านให้ตามเกณฑ์ และส่งเข้ารายงานผู้บริหาร</p>
      {!rows.length ? <div className="empty">ยังไม่มีพนักงานในรอบนี้{exam.milestone_day >= 100000 ? ' (ต้องผ่านทดลองงานแล้ว ณ วันสอบ และตั้งวันสอบในตั้งค่าชุดสอบ)' : ''}</div> : (
        <div className="hr-sheet">
          {rows.map((x) => {
            const pct = x.score === '' ? null : Math.round((Number(x.score) / full) * 100);
            const pass = pct === null ? null : pct >= exam.pass_percent;
            return (
              <div key={x.id} className="hr-row">
                <div className="hr-who"><b>{x.full_name}</b><span className="muted small">{x.emp_code}{x.position ? ` · ${x.position}` : ''}</span></div>
                <label className="hr-score"><input type="number" min="0" max={full} step="0.5" value={x.score} onChange={(e) => upd(x.id, 'score', e.target.value)} placeholder="คะแนน" /><span className="muted small">/ {full}</span></label>
                <span className={`pill ${pass === null ? '' : pass ? 'ok' : 'bad'}`}>{pass === null ? 'ยังไม่บันทึก' : pass ? `ผ่าน ${pct}%` : `ไม่ผ่าน ${pct}%`}</span>
                <textarea className="hr-note" rows={1} value={x.note} onChange={(e) => upd(x.id, 'note', e.target.value)} placeholder="สรุปผล / ข้อเสนอแนะ (แสดงในรายงานผู้บริหาร)" />
              </div>
            );
          })}
        </div>
      )}
      {msg && <div className={`alert ${msg.ok ? 'ok' : 'bad'} small`} style={{ marginTop: 12 }}>{msg.text}</div>}
      {rows.length > 0 && <div className="actions"><button type="button" className="btn" disabled={busy} onClick={save}>{busy ? 'กำลังบันทึก…' : 'บันทึกผล'}</button></div>}
    </div>
  );
}
