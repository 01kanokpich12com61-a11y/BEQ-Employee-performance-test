import { reportCalendar, reportUrl } from '@/lib/report';
import { q } from '@/lib/db';
import { thDate, thDateTime, bkkToday } from '@/lib/util';
import { ActionButton } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function ReportsPage() {
  const [cal, execs] = await Promise.all([reportCalendar(), q("SELECT count(*)::int n FROM hr_recipients WHERE role='exec'")]);
  const today = bkkToday();
  return (
    <>
      <div className="topbar"><h1>รายงานผู้บริหาร</h1></div>
      <div className="alert info small">
        ทุกเช้า 08:00 น. ในวันที่พนักงานครบด่าน ระบบจะส่งสรุปผลให้ผู้บริหารทาง LINE อัตโนมัติ พร้อมลิงก์ดูรายละเอียด
        {execs[0].n === 0 ? <> · <b>ยังไม่มีผู้บริหารลงทะเบียนรับรายงาน</b> ตั้งค่าได้ที่หน้า ตั้งค่า / LINE</> : <> · ผู้รับรายงาน {execs[0].n} คน</>}
      </div>
      <div className="card">
        {cal.length === 0 ? <div className="empty">ไม่มีรายงานในช่วง 2 สัปดาห์ที่ผ่านมาและ 3 สัปดาห์ข้างหน้า</div> : (
          <div className="tw"><table className="t resp">
            <thead><tr><th>วันที่รายงาน</th><th>ด่าน</th><th>พนักงาน</th><th>ตรวจแล้ว</th><th>สถานะ</th><th></th></tr></thead>
            <tbody>{cal.map((r) => {
              const future = r.report_date > today;
              return (
                <tr key={r.report_date + r.milestone_day}>
                  <td className="cell-main">{thDate(r.report_date)}{r.report_date === today && <> <span className="pill warn">วันนี้</span></>}</td>
                  <td data-label="ด่าน">{r.milestone_day} วัน</td>
                  <td data-label="พนักงาน">{r.people} คน</td>
                  <td data-label="ตรวจแล้ว">{r.graded}/{r.people}{r.grading > 0 && <span className="small" style={{ color: 'var(--warn)' }}> (รอตรวจ {r.grading})</span>}</td>
                  <td data-label="สถานะ">{r.sent_at ? <span className="pill ok">ส่งแล้ว {thDateTime(r.sent_at).split(' ').pop()}</span> : future ? <span className="pill">รอวันรายงาน</span> : <span className="pill bad">ยังไม่ได้ส่ง</span>}</td>
                  <td className="nowrap"><div className="row" style={{ justifyContent: 'flex-end' }}>
                    <a className="btn ghost sm" href={reportUrl(r.report_date, r.milestone_day)} target="_blank" rel="noreferrer">ดูรายงาน</a>
                    {!future && <ActionButton url="/api/admin/reports" data={{ date: r.report_date, milestone: r.milestone_day }} confirm="ส่งรายงานนี้ให้ผู้บริหารทาง LINE ตอนนี้?" done="ส่งรายงานแล้ว">ส่งตอนนี้</ActionButton>}
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
