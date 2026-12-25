'use client';
/** Top bar on the print page: pick which company form to print. which = 7 (ระยะ 7 วัน) or 30 (30–119 วัน). */
export default function PrintBar({ id, which = 7, usingForm, stages, stage, extra = [] }) {
  const sample = id === 'sample';
  return (
    <div className="pf-bar">
      <a href={sample ? '/admin/eval-form' : `/admin/eval/${id}?stage=${typeof which === 'number' ? which : 7}`}>{sample ? '← กลับไปแบบฟอร์ม (ตัวอย่างข้อมูลสมมติ)' : '← กลับไปแก้ไข'}</a>
      {stages ? (
        <><span>ผลประเมินระยะ</span>{stages.map((s) => <a key={s} href={`?stage=${s}`} className={s === stage ? 'on' : ''}>{s} วัน</a>)}</>
      ) : (
        <><span>แยกระยะ</span>
          {[7, 30, 60, 90, 119, ...extra].map((s) => <a key={s} href={`?stage=${s}`} className={which === s ? 'on' : ''}>{s} วัน</a>)}
          <span>รวม</span>
          <a href="?stage=later" className={which === 'later' ? 'on' : ''}>30 – 119 วัน</a>
          <a href="?stage=all" className={which === 'all' ? 'on' : ''}>7 – 119 วัน</a></>
      )}
      <span className="pf-sp" />
      {usingForm && !sample && !stages && typeof which === 'number' ? <a href={`?stage=${which}&form=upload`}>พิมพ์บนไฟล์ PDF ที่อัปโหลด</a> : null}
      {stages ? <a href={`?stage=${stage}`}>ใช้แบบฟอร์ม BEQ ของระบบ</a> : null}
      <button type="button" onClick={() => window.print()}>พิมพ์ / บันทึกเป็น PDF</button>
    </div>
  );
}
