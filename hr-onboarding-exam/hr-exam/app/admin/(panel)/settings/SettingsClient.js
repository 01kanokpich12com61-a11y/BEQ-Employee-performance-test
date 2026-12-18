'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ActionButton, CopyButton } from '@/components/ui';

const KIND = { hr_report: 'ส่งรายงานให้ HR', exec_report: 'ส่งรายงานผู้บริหาร', hr_prereport: 'เตือน HR ก่อนรายงาน', exam_link: 'ส่งลิงก์ข้อสอบ', reminder: 'เตือนใกล้ครบกำหนด', hr_alert: 'แจ้ง HR มีข้อสอบรอตรวจ', result: 'แจ้งผลสอบ', cron: 'รอบตรวจประจำวัน' };

export default function SettingsClient({ line, webhookUrl, hr: allRecipients, hrCode, execCode, grace, notifyResult, cronReady, logs, company, formNo }) {
  const router = useRouter();
  const [wh, setWh] = useState(null);
  const [busy, setBusy] = useState(false);
  const [g, setG] = useState(grace);
  const hr = allRecipients.filter((h) => h.role !== 'exec');
  const execs = allRecipients.filter((h) => h.role === 'exec');
  const [co, setCo] = useState(company || '');
  const [fn, setFn] = useState(formNo || '');

  const setKey = async (key, value) => {
    try { await api('/api/admin/settings', 'POST', { action: 'set', key, value }); router.refresh(); } catch (e) { alert(e.message); }
  };

  return (
    <>
      <div className="topbar"><h1>ตั้งค่า / LINE</h1></div>

      <div className="card">
        <h2>🏢 ชื่อบริษัท</h2>
        <p className="small muted" style={{ marginTop: -6 }}>แสดงบนหน้าทำแบบทดสอบของพนักงานและเมนูหลังบ้าน</p>
        <div className="row" style={{ flexWrap: 'nowrap', maxWidth: 480 }}>
          <input type="text" value={co} maxLength={60} placeholder="เช่น บริษัท บีอีคิว จำกัด" onChange={(e) => setCo(e.target.value)} />
          <button type="button" className="btn" onClick={() => setKey('company_name', co.trim())}>บันทึก</button>
        </div>
      </div>

      <div className="card">
        <h2>🖨 เลขที่แบบฟอร์ม</h2>
        <p className="small muted" style={{ marginTop: -6 }}>พิมพ์ไว้ท้ายแบบประเมินทดลองงานทุกหน้า ชื่อบริษัทด้านบนจะอยู่หัวกระดาษ</p>
        <div className="row" style={{ flexWrap: 'nowrap', maxWidth: 480 }}>
          <input type="text" value={fn} maxLength={60} placeholder="เช่น FM-HR-005 Rev.00" onChange={(e) => setFn(e.target.value)} />
          <button type="button" className="btn" onClick={() => setKey('form_no', fn.trim())}>บันทึก</button>
        </div>
      </div>

      <div className="card">
        <h2>💬 LINE Official Account</h2>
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
        {line.configured && (
          <div className="row">
            <button className="btn" disabled={busy} onClick={async () => {
              setBusy(true); setWh(null);
              try { const r = await api('/api/admin/settings', 'POST', { action: 'webhook' }); setWh({ ok: r.test?.success !== false, text: `ตั้ง Webhook แล้ว · ทดสอบ: ${r.test?.statusCode ?? ''} ${r.test?.reason ?? ''}` }); }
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

      <div className="grid g2">
        <div className="card">
          <h2>✍️ ผู้ตรวจ (HR) ที่รับแจ้งเตือนทาง LINE</h2>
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
          <h2>📊 ผู้บริหารที่รับรายงานทาง LINE</h2>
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
          <p className="small">นับวันแบบ<b>ทุกวัน</b> รวมเสาร์–อาทิตย์และวันหยุด วันเริ่มงานคือวันที่ 1 (เปลี่ยนเป็นนับเฉพาะวันทำงานได้ทีละชุดในเมนู คลังข้อสอบ)<br /><b>วันแรก</b> HR กดส่งแบบทดสอบวันแรกเองจากหน้า พนักงาน ตอนปฐมนิเทศ<br /><b>08:00 น.</b> ส่งแบบทดสอบทาง LINE ให้พนักงานที่จะครบด่าน<b>พรุ่งนี้</b> (เช่น วันที่ 6 สำหรับด่าน 7 วัน) ให้ทำให้เสร็จภายในวันนั้น และส่งรายงานที่สรุปแล้วให้ <b>HR</b> สำหรับพนักงานที่<b>ครบวันนี้</b> เพื่อนำเสนอ CEO / COO<br /><b>16:00 น.</b> เตือนพนักงานที่ยังไม่ได้ทำ และสรุปให้ HR ว่ามีข้อสอบต้องตรวจก่อนรายงานพรุ่งนี้กี่ชุด (ส่งหลังกำหนดยังทำได้ แต่ระบบจะติดป้าย "ส่งช้า")</p>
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
        </div>
      </div>

      <div className="card">
        <h2>📜 ประวัติการแจ้งเตือนล่าสุด</h2>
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
