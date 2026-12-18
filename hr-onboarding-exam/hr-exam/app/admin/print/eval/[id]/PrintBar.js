'use client';
export default function PrintBar({ stages, stage, id }) {
  return (
    <div className="pf-bar">
      <a href={`/admin/eval/${id}?stage=${stage}`}>← กลับไปแก้ไข</a>
      <span>หน้า 1 ใช้ผลประเมินระยะ</span>
      {stages.map((s) => <a key={s} href={`?stage=${s}`} className={s === stage ? 'on' : ''}>{s} วัน</a>)}
      <span className="pf-sp" />
      <button type="button" onClick={() => window.print()}>พิมพ์ / บันทึกเป็น PDF</button>
    </div>
  );
}
