'use client';
export default function PrintBar({ stages, stage, id, usingForm }) {
  return (
    <div className="pf-bar">
      <a href={id === 'sample' ? '/admin/eval-form' : `/admin/eval/${id}?stage=${stage}`}>{id === 'sample' ? '← กลับไปแบบฟอร์ม (ตัวอย่างข้อมูลสมมติ)' : '← กลับไปแก้ไข'}</a>
      <span>หน้า 1 ใช้ผลประเมินระยะ</span>
      {stages.map((s) => <a key={s} href={`?stage=${s}`} className={s === stage ? 'on' : ''}>{s} วัน</a>)}
      <span className="pf-sp" />
      {usingForm && id !== 'sample' ? <a href={`?stage=${stage}&form=system`}>ใช้แบบฟอร์มของระบบ</a> : null}
      <button type="button" onClick={() => window.print()}>พิมพ์ / บันทึกเป็น PDF</button>
    </div>
  );
}
