import { notFound } from 'next/navigation';
import { buildReport, checkSig } from '@/lib/report';
import { getSetting } from '@/lib/db';
import { thDate, fmtScore } from '@/lib/util';
import Brand from '@/components/Brand';
import { stageLabel, stageName, isPeriodic } from '@/lib/stage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'รายงานแบบทดสอบพนักงาน', robots: { index: false, follow: false } };

const STATE = { passed: ['ผ่าน', 'ok'], failed: ['ไม่ผ่าน', 'no'], grading: ['รอดำเนินการตรวจสอบ', 'wait'], not_submitted: ['ไม่ได้ส่ง', 'miss'], missing: ['ไม่ได้รับแบบทดสอบ', 'miss'] };

export default async function ReportPage({ params }) {
  const { date, m, sig } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,3}$/.test(m) || !checkSig(date, Number(m), sig)) notFound();
  const [rep, company] = await Promise.all([buildReport(date, Number(m)), getSetting('company_name', '')]);
  if (!rep) notFound();
  const t = rep.totals;
  return (
    <div className="hp rp">
      <header className="hp-nav"><div className="hp-wrap hp-nav-in"><Brand company={company} light /></div></header>
      <main className="hp-wrap">
        <section className="rp-head">
          <p className="hp-eyebrow">รายงานโดยฝ่าย HR ประจำวันที่ {thDate(date)}</p>
          <h1 className="hp-h1">ผลแบบทดสอบ<br />{stageName(rep.milestone)}</h1>
          <div className="rp-stats">
            <div><b>{t.all}</b><span>พนักงาน</span></div>
            <div><b className="g">{t.passed}</b><span>ผ่าน</span></div>
            <div><b className="r">{t.failed}</b><span>ไม่ผ่าน</span></div>
            {t.grading > 0 && <div><b>{t.grading}</b><span>รอตรวจ</span></div>}
            {t.notSubmitted > 0 && <div><b>{t.notSubmitted}</b><span>ไม่ได้ส่ง</span></div>}
          </div>
        </section>
        <section className="hp-card rp-card">
          <p className="hp-label">เกณฑ์ผ่าน {rep.passPercent}%</p>
          {rep.people.length === 0 && <p className="hp-muted">ไม่มีพนักงานที่ครบด่านนี้ในวันนี้</p>}
          {rep.people.map((p) => {
            const [label, cls] = STATE[p.state];
            return (
              <div key={p.id} className="rp-row">
                <div className="rp-who">
                  <b>{p.full_name.replace(/^\[TEST\]\s*/, '')}</b>
                  <span>{[p.emp_code, p.department, p.position].filter(Boolean).join(' · ')}</span>
                  {p.grader_note && <em>“{p.grader_note}”</em>}
                </div>
                <div className="rp-res">
                  {(p.state === 'passed' || p.state === 'failed') && <span className="rp-score">{fmtScore(p.total_score)}<small>/{fmtScore(p.max_score)}</small></span>}
                  {p.late && <span className="hm-st wait">ส่งช้า</span>}
                  <span className={`hm-st ${cls}`}>{label}{p.pct !== null && (p.state === 'passed' || p.state === 'failed') ? ` ${p.pct}%` : ''}</span>
                </div>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}
