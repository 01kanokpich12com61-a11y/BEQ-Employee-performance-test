import Link from 'next/link';
import { q } from '@/lib/db';
import { AddDepartment, RemoveDepartment } from './DeptActions';

export const dynamic = 'force-dynamic';

function ExamCard({ x, shared }) {
  const empty = x.mc + x.es === 0;
  const short = x.mc < x.mc_count || x.es < x.essay_count;
  let pill = <span className="pill ok">พร้อมใช้</span>;
  if (!x.active) pill = <span className="pill">ปิดใช้งาน</span>;
  else if (empty && !shared) pill = <span className="pill">ยังไม่มีข้อสอบ · ใช้ชุดกลาง</span>;
  else if (short) pill = <span className="pill warn">ข้อสอบไม่พอ</span>;
  return (
    <Link href={`/admin/exams/${x.id}`} className="card exam-card" style={{ opacity: x.active ? 1 : 0.6 }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <span className="exam-day">{x.milestone_day === 1 ? 'วันแรก' : <>{x.milestone_day} <small>วัน</small></>}</span>
        {pill}
      </div>
      <div style={{ fontWeight: 600, margin: '6px 0' }}>{x.title}</div>
      <div className="small muted">
        คลัง: ปรนัย {x.mc} ข้อ · อัตนัย {x.es} ข้อ<br />
        สุ่มต่อคน: ปรนัย {x.mc_count} · อัตนัย {x.essay_count} · ผ่าน {x.pass_percent}%<br />
        ส่งไปแล้ว {x.given} คน
      </div>
    </Link>
  );
}

export default async function ExamsPage() {
  const [exams, depts] = await Promise.all([
    q(`SELECT x.*, count(qq.*) FILTER (WHERE qq.qtype='mc' AND qq.active)::int mc,
              count(qq.*) FILTER (WHERE qq.qtype='essay' AND qq.active)::int es,
              (SELECT count(*)::int FROM assignments a WHERE a.exam_id=x.id) given
         FROM exams x LEFT JOIN questions qq ON qq.exam_id=x.id GROUP BY x.id ORDER BY x.milestone_day`),
    q(`SELECT DISTINCT trim(department) d FROM employees WHERE department IS NOT NULL AND trim(department) <> '' ORDER BY 1`),
  ]);
  const shared = exams.filter((x) => !x.department);
  const groups = {};
  for (const x of exams) if (x.department) (groups[x.department] ||= []).push(x);
  const names = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'th'));
  const withSet = new Set(names.map((n) => n.trim()));
  const suggest = depts.map((r) => r.d).filter((d) => !withSet.has(d));

  return (
    <>
      <div className="topbar">
        <h1>คลังข้อสอบ</h1>
        <div className="spacer" />
        <AddDepartment suggest={suggest} />
      </div>
      <div className="alert info small">
        พนักงานจะได้ข้อสอบของ<b>แผนกตัวเอง</b> (ตามช่อง แผนก ในข้อมูลพนักงาน) ถ้าแผนกนั้นยังไม่มีชุดของด่านไหน หรือคลังยังว่าง จะใช้<b>ชุดกลาง</b>แทน
        · ระบบสุ่มข้อและสลับลำดับตัวเลือกให้แต่ละคน แนะนำให้มีข้อในคลังมากกว่าจำนวนที่สุ่ม 3–5 เท่า
      </div>

      <section className="exam-group">
        <h2 className="exam-group-h">ชุดกลาง <span className="muted small">ใช้กับทุกแผนกที่ยังไม่มีชุดของตัวเอง และแบบทดสอบวันแรก</span></h2>
        <div className="grid g3">{shared.map((x) => <ExamCard key={x.id} x={x} shared />)}</div>
      </section>

      {names.map((n) => (
        <section key={n} className="exam-group">
          <h2 className="exam-group-h">
            แผนก{n.replace(/^(แผนก|ฝ่าย)\s*/, '')}
            <span className="spacer" />
            <RemoveDepartment name={n} />
          </h2>
          <div className="grid g3">{groups[n].map((x) => <ExamCard key={x.id} x={x} />)}</div>
        </section>
      ))}

      {!names.length && (
        <div className="card small muted" style={{ textAlign: 'center' }}>
          ยังไม่มีชุดข้อสอบแยกแผนก ทุกคนใช้ชุดกลาง · กด <b>เพิ่มชุดข้อสอบของแผนก</b> เพื่อสร้างชุดของแต่ละแผนก
        </div>
      )}
    </>
  );
}
