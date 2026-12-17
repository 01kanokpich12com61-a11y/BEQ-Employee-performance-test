import Link from 'next/link';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function ExamsPage() {
  const exams = await q(`
    SELECT x.*, count(qq.*) FILTER (WHERE qq.qtype='mc' AND qq.active)::int mc,
           count(qq.*) FILTER (WHERE qq.qtype='essay' AND qq.active)::int es,
           (SELECT count(*)::int FROM assignments a WHERE a.exam_id=x.id) given
      FROM exams x LEFT JOIN questions qq ON qq.exam_id=x.id GROUP BY x.id ORDER BY x.milestone_day`);
  return (
    <>
      <div className="topbar"><h1>คลังข้อสอบ</h1></div>
      <div className="alert info small">
        แต่ละช่วงอายุงานมีคลังข้อสอบของตัวเอง ระบบจะสุ่มข้อปรนัยและอัตนัยตามจำนวนที่ตั้งไว้ และสลับลำดับตัวเลือกให้แต่ละคน
        เพื่อไม่ให้ได้ชุดข้อสอบซ้ำกัน · แนะนำให้มีข้อในคลัง 50–100 ข้อต่อชุด
      </div>
      <div className="grid g3">
        {exams.map((x) => {
          const short = x.mc < x.mc_count || x.es < x.essay_count;
          return (
            <Link key={x.id} href={`/admin/exams/${x.id}`} className="card" style={{ color: 'inherit', textDecoration: 'none', marginBottom: 0, opacity: x.active ? 1 : 0.6 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span style={{ fontSize: 26, fontWeight: 700, color: 'var(--brand)' }}>{x.milestone_day} <span style={{ fontSize: 14 }}>วัน</span></span>
                {!x.active ? <span className="pill">ปิดใช้งาน</span> : short ? <span className="pill warn">ข้อสอบไม่พอ</span> : <span className="pill ok">พร้อมใช้</span>}
              </div>
              <div style={{ fontWeight: 600, margin: '6px 0' }}>{x.title}</div>
              <div className="small muted">
                คลัง: ปรนัย {x.mc} ข้อ · อัตนัย {x.es} ข้อ<br />
                สุ่มต่อคน: ปรนัย {x.mc_count} · อัตนัย {x.essay_count} · ผ่าน {x.pass_percent}%<br />
                ส่งไปแล้ว {x.given} คน
              </div>
            </Link>
          );
        })}
      </div>
    </>
  );
}
