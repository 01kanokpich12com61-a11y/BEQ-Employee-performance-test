'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ActionButton, CopyButton } from '@/components/ui';

const KIND = { hr_report: 'ส่งรายงานให้ HR', exec_report: 'ส่งรายงานผู้บริหาร', hr_prereport: 'เตือน HR ก่อนรายงาน', exam_link: 'ส่งลิงก์ข้อสอบ', reminder: 'เตือนใกล้ครบกำหนด', hr_alert: 'แจ้ง HR มีข้อสอบรอตรวจ', result: 'แจ้งผลสอบ', cron: 'รอบตรวจประจำวัน', appointment: 'แจ้งนัดประเมินพนักงาน', grader_digest: 'สรุปให้ผู้ตรวจ', grader_urgent: 'เตือนผู้ตรวจ (ต้องเสร็จวันนี้)' };

const MENU_BTNS = ['กำหนดการสอบ', 'รายละเอียดการสอบ', 'ผลการประเมิน', 'คู่มือการสอบ', 'ประกาศจาก HR', 'ติดต่อ HR'];
/** What the bot answers each button with (sample data; the real reply uses the employee's own data). */
function previewReply(i, ann, ct) {
  return [
    '📅 กำหนดการสอบของคุณสมหญิง\n\n✅ แบบทดสอบวันแรก · ส่งแล้ว\n✅ ด่าน 7 วัน · ส่งแล้ว\n👉 ด่าน 14 วัน · ทำได้แล้ว (ภายใน 27 ธ.ค.)\n• ด่าน 30 วัน · 12 ม.ค. 2570\n• ด่าน 60 วัน · 11 ก.พ. 2570\n• ด่าน 90 วัน · 13 มี.ค. 2570\n• ด่าน 119 วัน · 11 เม.ย. 2570',
    '📝 แบบทดสอบที่ต้องทำ\n\n• แบบทดสอบ 14 วัน\n  20 ข้อ (ตอบทุกข้อ)\n  เวลา 30 นาที\n  ทำภายใน 27 ธ.ค. 2569\n  [ลิงก์แบบทดสอบ]',
    '📊 ผลการประเมิน\n\n• แบบทดสอบวันแรก\n  ตรวจเรียบร้อยแล้ว\n• แบบทดสอบ 7 วัน\n  รอตรวจ\n\nฝ่าย HR จะแจ้งผลการประเมินให้ทราบ',
    '📖 คู่มือการสอบ\n\n1) ระบบส่งลิงก์มาทาง LINE 1 วันก่อนครบแต่ละด่าน\n2) ทำให้เสร็จภายในวันที่ได้รับ\n3) ตอบทุกข้อ บางชุดจับเวลา\n4) เน็ตหลุด เปิดลิงก์เดิมทำต่อได้\n5) ส่งหลังกำหนดได้ แต่จะบันทึกว่าส่งช้า\n6) เขียนความเห็นถึง HR ได้หลังส่ง',
    ann.trim() ? `📢 ประกาศจากฝ่าย HR\n\n${ann.trim()}` : 'ตอนนี้ยังไม่มีประกาศจากฝ่าย HR\n(พิมพ์ประกาศได้ในช่องด้านล่าง)',
    `☎️ ติดต่อฝ่าย HR\n\n${ct.trim() || 'พิมพ์คำถามทิ้งไว้ในแชตนี้ได้เลย ฝ่าย HR จะติดต่อกลับ\n(ใส่ช่องทางติดต่อได้ในช่องด้านล่าง)'}`,
  ][i];
}

const APPT_TIMES = Array.from({ length: 27 }, (_, i) => `${String(7 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

export default function SettingsClient({ line, webhookUrl, lineHook, hr: allRecipients, hrCode, execCode, grace, notifyResult, cronReady, logs, company, announcement, contact, richAt, quota, remindEmp, hrEach, pushes = {}, appt = { time: '17:00', place: '' }, backupAt = '' }) {
  const router = useRouter();
  const [wh, setWh] = useState(null);
  const [busy, setBusy] = useState(false);
  const [g, setG] = useState(grace);
  const hr = allRecipients.filter((h) => h.role !== 'exec');
  const execs = allRecipients.filter((h) => h.role === 'exec');
  const [co, setCo] = useState(company || '');
  const [ann, setAnn] = useState(announcement || '');
  const [ct, setCt] = useState(contact || '');
  const [rm, setRm] = useState(null);
  const [rmBusy, setRmBusy] = useState(false);
  const [pv, setPv] = useState(null);
  const [at, setAt] = useState(appt.time);
  const [ap, setAp] = useState(appt.place);

  const setKey = async (key, value) => {
    try { await api('/api/admin/settings', 'POST', { action: 'set', key, value }); router.refresh(); } catch (e) { alert(e.message); }
  };

  return (
    <>
      <div className="topbar"><h1>ตั้งค่า / LINE</h1></div>

      <div className="card">
        <h2>ชื่อบริษัท</h2>
        <p className="small muted" style={{ marginTop: -6 }}>แสดงบนหน้าทำแบบทดสอบของพนักงานและเมนูหลังบ้าน</p>
        <div className="row" style={{ flexWrap: 'nowrap', maxWidth: 480 }}>
          <input type="text" value={co} maxLength={60} placeholder="เช่น บริษัท บีอีคิว จำกัด" onChange={(e) => setCo(e.target.value)} />
          <button type="button" className="btn" onClick={() => setKey('company_name', co.trim())}>บันทึก</button>
        </div>
      </div>

      <div className="card">
        <h2>LINE Official Account</h2>
        {!line.configured ? (
          <div className="alert warn">
            ยังไม่ได้เชื่อม LINE OA — ต้องตั้งค่า <span className="mono">LINE_CHANNEL_SECRET</span> และ <span className="mono">LINE_CHANNEL_ACCESS_TOKEN</span> ในระบบ (ผู้ดูแลระบบตั้งที่ Vercel → Settings → Environment Variables แล้ว Redeploy)
          </div>
        ) : line.bot ? (
          <div className="row" style={{ marginBottom: 12 }}>
            {line.bot.pic && <img src={line.bot.pic} alt="" width={44} height={44} style={{ borderRadius: '50%' }} />}
            <div><b>{line.bot.name}</b><div className="muted small">LINE ID: {line.bot.basicId}</div></div>
            <span className="pill ok">เชื่อมต่อแล้ว</span>
          </div>
        ) : <div className="alert bad">เชื่อม LINE ไม่สำเร็จ: {line.error}</div>}
        <label className="f"><span>Webhook URL</span>
          <div className="row" style={{ flexWrap: 'nowrap' }}><input type="text" readOnly value={webhookUrl} className="mono" /><CopyButton text={webhookUrl} label="คัดลอก" /></div>
        </label>
        {lineHook && (lineHook.url !== webhookUrl || !lineHook.active) && (
          <div className="alert bad small">
            ⚠ ตอนนี้ LINE ส่งข้อความไปที่ <b className="mono" style={{ wordBreak: 'break-all' }}>{lineHook.url || '(ยังไม่ได้ตั้ง)'}</b>{!lineHook.active && ' และ Webhook ยังปิดอยู่'}
            <br />ซึ่งไม่ใช่ระบบนี้ พนักงานจึงได้ข้อความแบบเก่า หรือผูกรหัสไม่ได้ · กดปุ่ม "ตั้งค่า Webhook อัตโนมัติ + ทดสอบ" ด้านล่างเพื่อแก้
          </div>
        )}
        {lineHook && lineHook.url === webhookUrl && lineHook.active && <div className="small" style={{ color: 'var(--ok)', marginBottom: 8 }}>✓ LINE ส่งข้อความมาที่ระบบนี้ถูกต้อง</div>}
        {line.configured && (
          <div className="row">
            <button className="btn" disabled={busy} onClick={async () => {
              setBusy(true); setWh(null);
              try { const r = await api('/api/admin/settings', 'POST', { action: 'webhook' }); setWh({ ok: r.test?.success !== false, text: `ตั้ง Webhook แล้ว · ทดสอบ: ${r.test?.statusCode ?? ''} ${r.test?.reason ?? ''}` }); router.refresh(); }
              catch (e) { setWh({ ok: false, text: e.message }); }
              setBusy(false);
            }}>{busy ? 'กำลังตั้งค่า…' : 'ตั้งค่า Webhook อัตโนมัติ + ทดสอบ'}</button>
            {wh && <span className={`pill ${wh.ok ? 'ok' : 'bad'}`}>{wh.text}</span>}
          </div>
        )}
        <div className="alert info small" style={{ marginTop: 14, marginBottom: 0 }}>
          ใน LINE Official Account Manager → ตั้งค่า → Messaging API / การตอบกลับ: เปิด <b>Webhook</b> และปิด <b>ข้อความตอบกลับอัตโนมัติ</b> กับ <b>ข้อความทักทาย</b> เพื่อให้ระบบตอบพนักงานได้
        </div>
      </div>

      <div className="card qt-card">
        <h2>การใช้ข้อความ LINE เดือนนี้</h2>
        {quota ? (
          <div className="qt-meter">
            <div className="qt-top"><b>{quota.used.toLocaleString()}</b><span>{quota.limit ? ` / ${quota.limit.toLocaleString()} ข้อความ` : ' ข้อความ (ไม่จำกัด)'}</span></div>
            {quota.limit ? <div className="qt-bar"><i style={{ width: `${Math.min(100, (quota.used / quota.limit) * 100)}%` }} className={quota.used / quota.limit > 0.8 ? 'hot' : ''} /></div> : null}
          </div>
        ) : <p className="muted small">{line.configured ? 'ดึงข้อมูลจาก LINE ไม่ได้ตอนนี้' : 'เชื่อม LINE OA ก่อนจึงจะเห็นยอดการใช้'}</p>}
        <p className="small muted" style={{ marginTop: 10 }}>นับเฉพาะข้อความที่ระบบส่งเองก่อน (1 ครั้งต่อ 1 คน ไม่ว่ามีกี่การ์ด) · ข้อความที่ตอบเมื่อพนักงานกดเมนูหรือพิมพ์เข้ามา <b>ไม่นับ</b></p>
        <div className="qt-split small">
          <span>ส่งแบบทดสอบ <b>{pushes.exam_link || 0}</b></span>
          <span>เตือนพนักงาน <b>{pushes.reminder || 0}</b></span>
          <span>แจ้งนัดประเมิน <b>{pushes.appointment || 0}</b></span>
          <span>แจ้ง HR / ผู้ตรวจ <b>{(pushes.hr_alert || 0) + (pushes.hr_report || 0) + (pushes.hr_prereport || 0) + (pushes.grader_digest || 0) + (pushes.grader_urgent || 0)}</b></span>
          <span>รายงานผู้บริหาร <b>{pushes.exec_report || 0}</b></span>
        </div>
        <div className="qt-opts">
          <label className="row small"><input type="checkbox" checked={remindEmp !== '0'} onChange={(e) => setKey('remind_employee', e.target.checked ? '1' : '0')} />
            <span><b>เตือนพนักงานที่ยังไม่ทำ ตอน 17:00</b> · เฉพาะวันที่ครบกำหนด (เลยกำหนดแล้วไม่เตือน) ใช้ 1 ข้อความต่อคนที่ยังไม่ส่ง</span></label>
          <label className="row small"><input type="checkbox" checked={hrEach === '1'} onChange={(e) => setKey('hr_alert_each', e.target.checked ? '1' : '0')} />
            <span><b>แจ้ง HR ทุกครั้งที่มีคนส่งข้อสอบ</b> · ปิดไว้ประหยัดกว่า: HR ได้สรุปรวมวันละครั้งตอน 17:00 แทน</span></label>
        </div>
      </div>

      <div className="card rm-card">
        <h2>เมนู LINE OA</h2>
        <div className="rm-grid">
          <div>
            <div className="rm-phone">
              {pv === null ? <div className="rm-chat rm-empty">กดปุ่มในเมนูด้านล่างเพื่อลอง</div> : (
                <div className="rm-chat">
                  <div className="rm-me">{MENU_BTNS[pv]}</div>
                  <div className="rm-bot">{previewReply(pv, announcement || '', contact || '')}</div>
                  {((pv === 4 && ann !== (announcement || '')) || (pv === 5 && ct !== (contact || ''))) && <div className="rm-note">ข้อความที่แก้ยังไม่ได้บันทึก LINE จะตอบตามที่บันทึกไว้ด้านบน กด "บันทึก" ก่อน</div>}
                </div>
              )}
              <div className="rm-wrap">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/line-richmenu.jpg" alt="เมนู 6 ปุ่มใน LINE OA" className="rm-img" />
                {MENU_BTNS.map((b, i) => (
                  <button key={b} type="button" className={`rm-hot${pv === i ? ' on' : ''}`} style={{ left: `${(i % 3) * 33.333}%`, top: `${Math.floor(i / 3) * 50}%` }}
                    onClick={() => setPv(i)} aria-label={`ลองกด ${b}`} />
                ))}
              </div>
            </div>
            <p className="muted small" style={{ margin: '8px 0 0' }}>ลองกดปุ่มบนรูปเพื่อดูว่าพนักงานจะได้รับข้อความอะไร (ตัวอย่าง)</p>
          </div>
          <div>
            <p className="small" style={{ marginTop: 0 }}>เมนู 6 ปุ่มใต้ช่องแชตของ LINE OA พนักงานกดแล้วระบบตอบให้ทันที</p>
            <ul className="small rm-list">
              <li><b>กำหนดการสอบ</b> วันที่ของแต่ละด่าน ด่านที่ส่งแล้วมี ✅</li>
              <li><b>รายละเอียดการสอบ</b> แบบทดสอบที่ต้องทำ จำนวนข้อ เวลา กำหนดส่ง และลิงก์</li>
              <li><b>ผลการประเมิน</b> ด่านที่ส่งแล้ว (ไม่แสดงคะแนน เว้นแต่เปิดแจ้งผลไว้ด้านล่าง)</li>
              <li><b>คู่มือการสอบ</b> วิธีทำแบบทดสอบ</li>
              <li><b>ประกาศจาก HR</b> และ <b>ติดต่อ HR</b> ข้อความที่ตั้งไว้ด้านล่าง</li>
            </ul>
            <div className="row">
              <button className="btn" disabled={rmBusy || !line.configured} onClick={async () => {
                setRmBusy(true); setRm(null);
                try { await api('/api/admin/settings', 'POST', { action: 'richmenu' }); setRm({ ok: true, t: 'ติดตั้งเมนูแล้ว เปิดแชต LINE OA ใหม่เพื่อดูเมนู' }); router.refresh(); }
                catch (e) { setRm({ ok: false, t: e.message }); }
                setRmBusy(false);
              }}>{rmBusy ? 'กำลังติดตั้ง…' : richAt ? 'ติดตั้งเมนูอีกครั้ง' : 'ติดตั้งเมนูใน LINE OA'}</button>
              {!line.configured && <span className="muted small">เชื่อม LINE OA ก่อน</span>}
              {richAt && !rm && <span className="pill ok">ติดตั้งแล้ว {richAt}</span>}
              {rm && <span className={`pill ${rm.ok ? 'ok' : 'bad'}`}>{rm.t}</span>}
            </div>
          </div>
        </div>
        <div className="grid g2" style={{ marginTop: 16 }}>
          <label className="f"><span>ประกาศจาก HR (ตอบเมื่อพนักงานกด "ประกาศจาก HR")</span>
            <textarea rows={5} maxLength={1000} value={ann} onChange={(e) => setAnn(e.target.value)} placeholder="เช่น สัปดาห์นี้มีอบรมความปลอดภัย วันศุกร์ 10:00 ห้องประชุมใหญ่" />
            <div className="row" style={{ marginTop: 6 }}><button type="button" className="btn ghost sm" disabled={ann === (announcement || '')} onClick={() => setKey('hr_announcement', ann)}>บันทึกประกาศ</button><span className="muted small">{ann.length}/1000</span>{ann !== (announcement || '') ? <span className="pill warn">ยังไม่ได้บันทึก</span> : announcement ? <span className="pill ok">บันทึกแล้ว</span> : null}</div>
          </label>
          <label className="f"><span>ช่องทางติดต่อ HR (ตอบเมื่อกด "ติดต่อ HR")</span>
            <textarea rows={5} maxLength={400} value={ct} onChange={(e) => setCt(e.target.value)} placeholder={'เช่น คุณนภา ฝ่ายบุคคล\nโทร 02-xxx-xxxx ต่อ 123\nอีเมล hr@beq.co.th\nจันทร์–ศุกร์ 08:30–17:30'} />
            <div className="row" style={{ marginTop: 6 }}><button type="button" className="btn ghost sm" disabled={ct === (contact || '')} onClick={() => setKey('hr_contact', ct)}>บันทึกช่องทางติดต่อ</button><span className="muted small">{ct.length}/400</span>{ct !== (contact || '') ? <span className="pill warn">ยังไม่ได้บันทึก</span> : contact ? <span className="pill ok">บันทึกแล้ว</span> : null}</div>
          </label>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>ผู้ตรวจ (HR) ที่รับแจ้งเตือนทาง LINE</h2>
          <p className="small muted">เมื่อมีพนักงานส่งข้อสอบที่มีข้ออัตนัย ระบบจะแจ้ง HR ตามรายชื่อนี้พร้อมลิงก์ไปหน้าตรวจ</p>
          {hrCode ? (
            <div className="alert info">วิธีลงทะเบียน: เพิ่มเพื่อน LINE OA แล้วพิมพ์ <b className="mono">HR {hrCode}</b></div>
          ) : <p className="small">ยังไม่มีรหัสลงทะเบียน HR</p>}
          <ActionButton url="/api/admin/settings" data={{ action: 'hr_code' }} confirm={hrCode ? 'สร้างรหัสใหม่? รหัสเดิมจะใช้ลงทะเบียนไม่ได้ (คนที่ลงทะเบียนแล้วยังอยู่)' : undefined}>{hrCode ? 'สร้างรหัสใหม่' : 'สร้างรหัสลงทะเบียน HR'}</ActionButton>
          <table className="t" style={{ marginTop: 12 }}><tbody>
            {hr.length === 0 && <tr><td className="muted small">ยังไม่มี HR ลงทะเบียน</td></tr>}
            {hr.map((h) => (
              <tr key={h.id}><td>{h.display_name || '(ไม่ทราบชื่อ)'}</td><td className="small muted">{h.created_at}</td>
                <td className="right"><ActionButton url="/api/admin/settings" data={{ action: 'hr_remove', id: h.id }} confirm="นำออกจากรายชื่อรับแจ้งเตือน?">นำออก</ActionButton></td></tr>
            ))}
          </tbody></table>
        </div>

        <div className="card">
          <h2>ผู้บริหารที่รับรายงานทาง LINE</h2>
          <p className="small muted">เช่น CEO และ COO ใช้รับรายงานเมื่อ HR กด "ส่งให้ผู้บริหาร" ในหน้ารายงานผู้บริหาร (ไม่บังคับ ถ้า HR นำเสนอเองก็ไม่ต้องลงทะเบียน)</p>
          {execCode ? (
            <div className="alert info">วิธีลงทะเบียน: เพิ่มเพื่อน LINE OA แล้วพิมพ์ <b className="mono">ผู้บริหาร {execCode}</b></div>
          ) : <p className="small">ยังไม่มีรหัสลงทะเบียนผู้บริหาร</p>}
          <ActionButton url="/api/admin/settings" data={{ action: 'exec_code' }} confirm={execCode ? 'สร้างรหัสใหม่? รหัสเดิมจะใช้ลงทะเบียนไม่ได้' : undefined}>{execCode ? 'สร้างรหัสใหม่' : 'สร้างรหัสลงทะเบียนผู้บริหาร'}</ActionButton>
          <table className="t" style={{ marginTop: 12 }}><tbody>
            {execs.length === 0 && <tr><td className="muted small">ยังไม่มีผู้บริหารลงทะเบียน</td></tr>}
            {execs.map((h) => (
              <tr key={h.id}><td>{h.display_name || '(ไม่ทราบชื่อ)'}</td><td className="small muted">{h.created_at}</td>
                <td className="right"><ActionButton url="/api/admin/settings" data={{ action: 'hr_remove', id: h.id }} confirm="นำออกจากรายชื่อรับรายงาน?">นำออก</ActionButton></td></tr>
            ))}
          </tbody></table>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>⏱ การส่งอัตโนมัติ</h2>
          <p className="small">นับวันแบบ<b>ทุกวัน</b> รวมเสาร์–อาทิตย์และวันหยุด วันเริ่มงานคือวันที่ 1 (เปลี่ยนเป็นนับเฉพาะวันทำงานได้ทีละชุดในเมนู คลังข้อสอบ)<br /><b>วันแรก</b> HR กดส่งแบบทดสอบวันแรกเองจากหน้า พนักงาน ตอนปฐมนิเทศ<br /><b>09:00 น.</b> ส่งแบบทดสอบทาง LINE ให้พนักงานที่จะครบด่าน<b>พรุ่งนี้</b> (เช่น วันที่ 6 สำหรับด่าน 7 วัน) ให้ทำให้เสร็จภายในวันนั้น และส่งรายงานที่สรุปแล้วให้ <b>HR</b> สำหรับพนักงานที่<b>ครบวันนี้</b> เพื่อนำเสนอ CEO / COO<br /><b>17:00 น.</b> เตือนพนักงานที่ยังไม่ได้ทำ และสรุปให้ HR ว่ามีข้อสอบต้องตรวจก่อนรายงานพรุ่งนี้กี่ชุด (ส่งหลังกำหนดยังทำได้ แต่ระบบจะติดป้าย "ส่งช้า")</p>
          {!cronReady && <div className="alert warn small">ยังไม่ได้ตั้งค่า CRON_SECRET — รอบอัตโนมัติจะไม่ทำงาน</div>}
          <label className="f"><span>ถ้าเพิ่มพนักงานช้า ยังส่งให้อัตโนมัติได้ถึง (วัน หลังวันที่ครบ)</span>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input type="number" min="0" max="30" value={g} onChange={(e) => setG(e.target.value)} style={{ maxWidth: 100 }} />
              <button className="btn ghost sm" onClick={() => setKey('grace_days', g)}>บันทึก</button>
            </div>
          </label>
          <p className="small muted" style={{ marginTop: -6 }}>ป้องกันไม่ให้ระบบส่งแบบทดสอบเก่าย้อนหลังให้พนักงานที่ทำงานมานานแล้ว (เช่น ตอนเริ่มใช้ระบบครั้งแรก) ถ้าต้องการส่งย้อนหลัง ใช้ปุ่ม “ส่งข้อสอบ” ในหน้าพนักงาน</p>
          <label className="row" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={notifyResult === '1'} onChange={(e) => setKey('notify_result', e.target.checked ? '1' : '0')} />
            แจ้งคะแนนและผลผ่าน/ไม่ผ่านให้พนักงานทาง LINE หลังตรวจเสร็จ
          </label>
          <p className="small muted" style={{ margin: '4px 0 0 26px' }}>ชุดที่มีข้อเขียน: แจ้งทันทีเมื่อ HR ยืนยันคะแนนข้อเขียน · ชุดที่มีแต่ข้อเลือกตอบ: แจ้งวันถัดไปตอน 09:00 น.</p>
        </div>

        <div className="card" id="backup">
          <h2>สำรองข้อมูล</h2>
          <p className="small">ดาวน์โหลดข้อมูลทั้งหมดในระบบเป็นไฟล์ Excel ไฟล์เดียว แยกแผ่นงานตามหมวด ได้แก่ พนักงาน แผนก ชุดข้อสอบ คำถาม การสอบ คำตอบ แบบประเมิน เลขเอกสาร วันหยุด ผู้ใช้หลังบ้าน ประวัติการแจ้งเตือน และการตั้งค่า แนะนำให้ดาวน์โหลดเก็บไว้<b>เดือนละครั้ง</b> (ในไฟล์ไม่มีรหัสผ่าน)</p>
          <div className="row">
            <a className="btn" href="/api/admin/backup" download onClick={() => setTimeout(() => window.location.reload(), 4000)}>ดาวน์โหลดข้อมูลทั้งหมด (Excel)</a>
            <span className="small muted">{backupAt ? `ครั้งล่าสุด ${new Date(backupAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' })}` : 'ยังไม่เคยสำรองข้อมูล'}</span>
          </div>
        </div>

        <div className="card">
          <h2>📅 นัดประเมิน 30 / 60 / 90 วัน</h2>
          <p className="small">นับครบเดือนแล้วถอยไป 1 วัน เช่น เริ่มงาน 26 ต.ค. 2569 → <b>23 พ.ย.</b> ส่งแบบทดสอบ ทำให้เสร็จในวันนั้น → <b>24 พ.ย.</b> ผู้ตรวจตรวจข้อเขียนให้เสร็จ และระบบแจ้งนัดพนักงานทาง LINE ตอน 09:00 → <b>25 พ.ย.</b> นัดประเมิน (ถ้าตรงวันหยุด ระบบเลื่อนเป็นวันทำงานก่อนหน้า)</p>
          <div className="g2 grid" style={{ gap: 12 }}>
            <label className="f"><span>เวลานัดประเมิน (ตั้งแต่)</span>
              <select value={at} onChange={(e) => setAt(e.target.value)} style={{ width: '100%' }}>
                {[...new Set([...APPT_TIMES, at])].sort().map((t) => <option key={t} value={t}>{t} น.</option>)}
              </select></label>
            <label className="f"><span>สถานที่ (ไม่ใส่ก็ได้)</span><input type="text" value={ap} maxLength={120} placeholder="เช่น ห้องประชุม HR ชั้น 2" onChange={(e) => setAp(e.target.value)} style={{ width: '100%' }} /></label>
          </div>
          <div className="row">
            <button type="button" className="btn ghost sm" disabled={at === appt.time && ap === appt.place} onClick={async () => { if (at !== appt.time) await setKey('appt_time', at); if (ap !== appt.place) await setKey('appt_place', ap.trim()); }}>บันทึกนัดประเมิน</button>
            {(at !== appt.time || ap !== appt.place) && <span className="pill warn">ยังไม่ได้บันทึก</span>}
          </div>
        </div>
      </div>

      <div className="card">
        <h2>ประวัติการแจ้งเตือนล่าสุด</h2>
        <div className="tw"><table className="t">
          <thead><tr><th>เวลา</th><th>ประเภท</th><th>พนักงาน</th><th>ผล</th></tr></thead>
          <tbody>
            {logs.length === 0 && <tr><td colSpan={4} className="empty">ยังไม่มี</td></tr>}
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="small nowrap">{l.at}</td>
                <td className="small">{KIND[l.kind] || l.kind}</td>
                <td className="small">{l.name || '-'}</td>
                <td className="small">{l.ok ? <span className="pill ok">สำเร็จ</span> : <span className="pill bad">ไม่สำเร็จ</span>} {l.kind === 'cron' || !l.ok ? <span className="muted">{l.detail}</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </>
  );
}
