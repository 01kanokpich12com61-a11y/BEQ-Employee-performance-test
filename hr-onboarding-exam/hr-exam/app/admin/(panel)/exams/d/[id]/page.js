import { requireFull } from '@/lib/auth';
import { notFound } from 'next/navigation';
import { q, one } from '@/lib/db';
import { deptKey } from '@/lib/schedule';
import DeptClient from './DeptClient';
import GraderPicker from '@/components/GraderPicker';
import { graderChoices, GRADERS_OF_X } from '@/lib/graders';

export const dynamic = 'force-dynamic';

export default async function DeptPage({ params }) {
  await requireFull();
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const d = await one('SELECT id, name, cycle, head_cycle, graders, sup1, sup2 FROM departments WHERE id=$1', [id]);
  if (!d) notFound();
  const [exams, emps] = await Promise.all([
    q(`SELECT x.id, x.title, x.milestone_day, x.active, x.auto_send, x.mc_count, x.essay_count, x.pass_percent, x.mode, x.draw_all, x.time_limit_min, x.format, x.audience, x.exam_date::text exam_on, x.open_time, x.close_time, x.close_date::text close_on,
              count(qq.*) FILTER (WHERE qq.qtype IN ('mc','match','select') AND qq.active AND NOT (qq.qtype='mc' AND qq.correct_index IS NULL))::int mc,
              count(qq.*) FILTER (WHERE qq.qtype IN ('essay','draw') AND qq.active)::int es,
              count(qq.*) FILTER (WHERE qq.active AND qq.qtype='mc' AND qq.correct_index IS NULL)::int pending,
              (SELECT count(*)::int FROM assignments a WHERE a.exam_id=x.id) given,
              (SELECT string_agg(u.display_name, ', ' ORDER BY u.display_name) FROM admin_users u WHERE u.active AND u.id = ANY(${GRADERS_OF_X})) grader_names
         FROM exams x LEFT JOIN questions qq ON qq.exam_id=x.id
        WHERE x.department=$1 GROUP BY x.id ORDER BY x.milestone_day`, [d.name]),
    q('SELECT department, is_head, no_exam FROM employees WHERE active'),
  ]);
  const mineE = emps.filter((e) => deptKey(e.department) === deptKey(d.name));
  const staff = mineE.length;
  const heads = mineE.filter((e) => e.is_head && !e.no_exam).length;
  const choices = await graderChoices();
  return (
    <>
      <DeptClient dept={d} exams={exams} staff={staff} heads={heads} />
      <GraderPicker url={`/api/admin/departments/${d.id}`} value={d.graders || []} choices={choices}
        title={`ผู้ตรวจข้อเขียนแผนก ${d.name}`}
        help="ใช้กับทุกชุดข้อสอบของแผนกนี้ (ตั้งชุดไหนให้คนอื่นตรวจแทนได้ในหน้าชุดข้อสอบ) · ผู้ตรวจเห็นเฉพาะข้อสอบที่มอบหมาย และได้สรุปทาง LINE วันละครั้ง 17:00" />
      <GraderPicker url={`/api/admin/departments/${d.id}`} action="sup1" value={d.sup1 || []} choices={choices}
        title="หัวหน้าชั้นต้น (ประเมินพนักงาน)" who="หัวหน้าชั้นต้น" emptyText="ไม่ได้เลือก ข้ามขั้นหัวหน้าชั้นต้น"
        help="ต่อจากพนักงาน: อ่านความเห็นพนักงาน ให้คะแนนข้อ 1–10 เลือกผล เขียนความเห็น และเซ็น · มีหลายคน ทุกคนต้องประเมิน ครบแล้วจึงส่งต่อ · ไม่เลือก = ข้ามขั้นนี้" />
      <GraderPicker url={`/api/admin/departments/${d.id}`} action="sup2" value={d.sup2 || []} choices={choices}
        title="หัวหน้าชั้นสูงสุด (ประเมินพนักงาน)" who="หัวหน้าชั้นสูงสุด" emptyText="ไม่ได้เลือก ข้ามขั้นหัวหน้าชั้นสูงสุด"
        help="ให้คะแนนข้อ 1–10 เลือกผล เขียนความเห็น และเซ็น (เห็นคะแนนของหัวหน้าชั้นต้นประกอบ) · คะแนนของหัวหน้าชั้นสูงสุดคือคะแนนที่พิมพ์ในแบบฟอร์ม · มีหลายคน ทุกคนต้องประเมิน (พิมพ์ค่าเฉลี่ย) · ไม่เลือก = ข้ามขั้นนี้" />
    </>
  );
}
