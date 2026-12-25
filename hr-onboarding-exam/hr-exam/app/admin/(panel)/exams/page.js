import { requireFull } from '@/lib/auth';
import Link from 'next/link';
import { q } from '@/lib/db';
import { deptKey } from '@/lib/schedule';
import { AddDepartment } from './DeptActions';
import { ActionButton } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function ExamsPage() {
  await requireFull();
  const [depts, exams, emps] = await Promise.all([
    q('SELECT id, name FROM departments ORDER BY name'),
    q(`SELECT x.id, x.department, x.milestone_day, x.active, x.mc_count, x.essay_count,
              count(qq.*) FILTER (WHERE qq.active)::int n,
              count(qq.*) FILTER (WHERE qq.qtype IN ('mc','match','select') AND qq.active AND NOT (qq.qtype='mc' AND qq.correct_index IS NULL))::int mc,
              count(qq.*) FILTER (WHERE qq.qtype IN ('essay','draw') AND qq.active)::int es
         FROM exams x LEFT JOIN questions qq ON qq.exam_id=x.id GROUP BY x.id`),
    q(`SELECT department FROM employees WHERE active AND NOT no_exam`),
  ]);
  const staff = {};
  for (const e of emps) { const k = deptKey(e.department); staff[k] = (staff[k] || 0) + 1; }
  const known = new Set(depts.map((d) => deptKey(d.name)));
  const missing = {};
  for (const e of emps) {
    const k = deptKey(e.department);
    if (!known.has(k)) missing[e.department?.trim() || '(ไม่ได้กรอกแผนก)'] = (missing[e.department?.trim() || '(ไม่ได้กรอกแผนก)'] || 0) + 1;
  }
  const cards = depts.map((d) => {
    const xs = exams.filter((x) => x.department === d.name && x.active);
    const ready = xs.filter((x) => x.mc + x.es > 0).length;
    return { ...d, stages: xs.length, ready, questions: xs.reduce((s, x) => s + x.n, 0), staff: staff[deptKey(d.name)] || 0 };
  });
  const suggest = Object.keys(missing).filter((n) => n !== '(ไม่ได้กรอกแผนก)');

  return (
    <>
      <div className="topbar">
        <h1>คลังข้อสอบ</h1>
        <div className="spacer" />
        <AddDepartment suggest={suggest} />
      </div>
      <p className="muted small" style={{ marginTop: -6 }}>แต่ละแผนกมีข้อสอบของตัวเอง กดที่แผนกเพื่อดูและเพิ่มข้อสอบทุกด่าน · พนักงานจะได้ข้อสอบตามช่อง <b>แผนก</b> ในข้อมูลพนักงาน</p>

      {Object.keys(missing).length > 0 && (
        <div className="alert warn small">
          พนักงานกลุ่มนี้ยังไม่ได้รับข้อสอบ เพราะแผนกยังไม่มีในคลัง:{' '}
          {Object.entries(missing).map(([n, c], i) => <span key={n}>{i > 0 && ' · '}<b>{n}</b> {c} คน</span>)}
          <div className="row" style={{ marginTop: 8, gap: 8, flexWrap: 'wrap' }}>
            <span>ถ้ากลุ่มไหนไม่ต้องสอบ (เช่น ผู้บริหาร) กดปุ่มนี้ แล้วรายการนี้จะหายไป:</span>
            {Object.entries(missing).filter(([n]) => n !== '(ไม่ได้กรอกแผนก)').map(([n, c]) => (
              <ActionButton key={n} className="btn ghost sm" url="/api/admin/employees/no-exam" data={{ department: n }}
                confirm={`ตั้งพนักงานแผนก "${n}" ทั้ง ${c} คนเป็น "ผู้บริหาร · ไม่ต้องสอบ"? ระบบจะไม่ส่งแบบทดสอบและแบบประเมินให้กลุ่มนี้`}>
                {n}: ไม่ต้องสอบ ({c} คน)
              </ActionButton>
            ))}
          </div>
        </div>
      )}

      {cards.length === 0 ? (
        <div className="card empty-dept">
          <h2>ยังไม่มีแผนก</h2>
          <p className="muted">เริ่มจากกด <b>+ เพิ่มแผนก</b> ระบบจะสร้างด่านช่วงทดลองงาน (วันแรก – 119 วัน) และรอบประเมิน 1 ปีให้ แล้วนำเข้าข้อสอบของแผนกได้เลย</p>
        </div>
      ) : (
        <div className="dept-grid">
          {cards.map((d) => (
            <Link key={d.id} href={`/admin/exams/d/${d.id}`} className="dept-card">
              <div className="dept-name">{d.name}</div>
              <div className="dept-meta">พนักงาน {d.staff} คน</div>
              <div className="dept-bar" aria-hidden="true"><span style={{ width: `${d.stages ? (d.ready / d.stages) * 100 : 0}%` }} /></div>
              <div className="dept-foot">
                <span>มีข้อสอบแล้ว <b>{d.ready}</b>/{d.stages} ด่าน</span>
                <span>{d.questions} ข้อ</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
