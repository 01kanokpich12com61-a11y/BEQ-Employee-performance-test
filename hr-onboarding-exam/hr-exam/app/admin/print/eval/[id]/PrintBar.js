'use client';
/** Top bar on the print page: pick which company form to print. which = 7 (ระยะ 7 วัน) or 30 (30–119 วัน). */
export default function PrintBar({ id, which = 7, usingForm, stages, stage }) {
  const sample = id === 'sample';
  return (
    <div className="pf-bar">
      <a href={sample ? '/admin/eval-form' : `/admin/eval/${id}?stage=${which === 1 ? 7 : which}`}>{sample ? '← กลับไปแบบฟอร์ม (ตัวอย่างข้อมูลสมมติ)' : '← กลับไปแก้ไข'}</a>
      {stages ? (
        <><span>ผลประเมินระยะ</span>{stages.map((s) => <a key={s} href={`?stage=${s}`} className={s === stage ? 'on' : ''}>{s} วัน</a>)}</>
      ) : (
        <><span>แบบฟอร์ม</span>
          <a href="?stage=7" className={which === 7 ? 'on' : ''}>ระยะ 7 วัน</a>
          <a href="?stage=30" className={which === 30 ? 'on' : ''}>30 / 60 / 90 / 119 วัน</a>
          <a href="?stage=all" className={which === 1 ? 'on' : ''}>รวมทุกระยะ 7 – 119 วัน</a></>
      )}
      <span className="pf-sp" />
      {usingForm && !sample && !stages && which !== 1 ? <a href={`?stage=${which}&form=upload`}>พิมพ์บนไฟล์ PDF ที่อัปโหลด</a> : null}
      {stages ? <a href={`?stage=${stage >= 30 ? 30 : 7}`}>ใช้แบบฟอร์ม BEQ ของระบบ</a> : null}
      <button type="button" onClick={() => window.print()}>พิมพ์ / บันทึกเป็น PDF</button>
    </div>
  );
}
