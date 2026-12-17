import { q, one } from './db';
import { bkkToday } from './util';
import { addDays } from './workcal';
import { uniqueLinkCode } from './employees';
import { createAssignment } from './exam';

/**
 * Trial data so HR can try the whole flow before real use.
 * Everything is tagged: questions start with TAG, employees use DEMO codes. clearDemo() removes it all.
 */
export const TAG = '[ตัวอย่าง] ';
const DEMO = [
  { code: 'DEMO01', name: 'ทดลอง วันแรก', dept: 'ทดลองระบบ', offset: 0, milestone: 1 },
  { code: 'DEMO02', name: 'ทดลอง ด่านเจ็ดวัน', dept: 'ทดลองระบบ', offset: -5, milestone: 7 },
];

// [question, [choices], correct index]
const MC = [
  ['เมื่อพบเหตุเพลิงไหม้ในที่ทำงาน สิ่งแรกที่ควรทำคืออะไร', ['เก็บของส่วนตัวให้ครบก่อน', 'ส่งเสียงเตือนผู้อื่นและแจ้งเหตุตามขั้นตอนของบริษัท', 'ใช้ลิฟต์ลงจากอาคารทันที', 'รอดูสถานการณ์สักพัก'], 1],
  ['ถ้าไม่สบายและมาทำงานไม่ได้ ควรทำอย่างไร', ['แจ้งหัวหน้างานโดยเร็วตามระเบียบการลา', 'หยุดไปก่อน แล้วค่อยบอกวันถัดไป', 'ฝากเพื่อนบอกต่อก็พอ', 'ไม่ต้องแจ้ง ถ้าหยุดแค่วันเดียว'], 0],
  ['ข้อมูลลูกค้าที่ได้รับระหว่างทำงานควรจัดการอย่างไร', ['ส่งต่อให้เพื่อนได้ ถ้าเป็นคนรู้จัก', 'ถ่ายรูปเก็บไว้ในโทรศัพท์ส่วนตัว', 'ใช้เฉพาะงานที่ได้รับมอบหมาย และไม่เปิดเผยต่อคนนอก', 'โพสต์ได้ถ้าปิดชื่อไว้'], 2],
  ['ได้รับอีเมลแปลก ๆ ขอให้กรอกรหัสผ่าน ควรทำอย่างไร', ['กรอกให้ เพราะอาจเป็นฝ่ายไอที', 'ส่งต่อให้เพื่อนช่วยดู', 'ตอบกลับไปถามว่าเป็นใคร', 'ไม่กดลิงก์ ไม่กรอกข้อมูล และแจ้งฝ่ายไอที'], 3],
  ['รหัสผ่านเข้าระบบของบริษัท ควรเก็บอย่างไร', ['เก็บเป็นความลับ ไม่ให้คนอื่นใช้', 'จดติดไว้ที่หน้าจอกันลืม', 'บอกเพื่อนร่วมทีมไว้เผื่อฉุกเฉิน', 'ใช้รหัสเดียวกับบัญชีส่วนตัว'], 0],
  ['ถ้าไม่เข้าใจงานที่ได้รับมอบหมาย ควรทำอย่างไร', ['เดาทำไปก่อน', 'ถามหัวหน้าหรือพี่เลี้ยงทันที', 'รอจนกว่าจะมีคนมาถาม', 'ข้ามงานนั้นไป'], 1],
  ['เกิดอุบัติเหตุเล็กน้อยระหว่างทำงาน ควรทำอย่างไร', ['ไม่ต้องบอกใคร ถ้าไม่เจ็บมาก', 'บอกเฉพาะเพื่อนที่อยู่ใกล้', 'แจ้งหัวหน้าและบันทึกตามขั้นตอน แม้บาดเจ็บเล็กน้อย', 'รอดูอาการสองสามวันก่อน'], 2],
  ['เมื่อลุกจากโต๊ะทำงาน ควรทำอย่างไรกับคอมพิวเตอร์', ['เปิดหน้าจอทิ้งไว้ จะได้กลับมาทำต่อเร็ว', 'ปิดแค่หน้าจอมอนิเตอร์', 'ฝากเพื่อนดูให้', 'ล็อกหน้าจอทุกครั้ง'], 3],
  ['ทางหนีไฟในอาคารควรเป็นอย่างไร', ['โล่ง ไม่มีของวางกีดขวาง', 'ใช้วางกล่องชั่วคราวได้', 'ล็อกไว้กันคนนอกเข้า', 'ใช้เป็นที่พักสูบบุหรี่ได้'], 0],
  ['ได้รับของขวัญราคาสูงจากคู่ค้า ควรทำอย่างไร', ['รับไว้ได้เลย', 'ทำตามนโยบายบริษัทและแจ้งหัวหน้า', 'รับแล้วแบ่งให้เพื่อน', 'ขายต่อ'], 1],
  ['ถ้าเห็นเพื่อนร่วมงานถูกกลั่นแกล้งหรือคุกคาม ควรทำอย่างไร', ['ทำเป็นไม่เห็น', 'โพสต์เล่าในโซเชียล', 'แจ้งหัวหน้าหรือ HR ตามช่องทางของบริษัท', 'รอให้เขาจัดการเอง'], 2],
  ['ช่วงทดลองงานมีไว้เพื่ออะไร', ['เพื่อลดเงินเดือน', 'เพื่อให้ทำงานล่วงเวลาได้มากขึ้น', 'ไม่มีความหมายอะไร', 'ให้ทั้งพนักงานและบริษัทได้ประเมินว่างานเหมาะกันไหม'], 3],
  ['ถ้ารู้ว่าจะมาทำงานสาย ควรทำอย่างไร', ['แจ้งหัวหน้าล่วงหน้า', 'มาถึงแล้วค่อยบอก', 'ไม่ต้องบอก ถ้าสายไม่เกินชั่วโมง', 'ฝากเพื่อนลงชื่อให้'], 0],
  ['อุปกรณ์ของบริษัท เช่น โน้ตบุ๊ก ควรใช้อย่างไร', ['ให้คนในบ้านยืมได้', 'ใช้เพื่องานและดูแลให้อยู่ในสภาพดี', 'ติดตั้งโปรแกรมอะไรก็ได้', 'นำไปใช้ทำธุรกิจส่วนตัว'], 1],
  ['ข้อมูลภายในบริษัทโพสต์ลงโซเชียลได้หรือไม่', ['ได้ทุกเรื่อง', 'ได้ ถ้าเป็นบัญชีส่วนตัว', 'ไม่ได้ ถ้ายังไม่ได้รับอนุญาต', 'ได้ ถ้าลบภายในหนึ่งวัน'], 2],
  ['ถ้าทำงานผิดพลาด ควรทำอย่างไร', ['ปิดเงียบไว้', 'โทษคนอื่น', 'รอให้มีคนเจอเอง', 'แจ้งหัวหน้าทันทีและช่วยหาทางแก้'], 3],
  ['งานที่ต้องใช้เครื่องจักรหรือสารเคมี ควรทำอย่างไร', ['สวมอุปกรณ์ป้องกันตามที่กำหนดทุกครั้ง', 'สวมเฉพาะตอนมีหัวหน้าอยู่', 'ไม่ต้องสวม ถ้าทำแป๊บเดียว', 'ถอดออกเมื่อรู้สึกร้อน'], 0],
  ['ถ้ามีคำถามเรื่องสวัสดิการหรือวันลา ควรติดต่อใคร', ['ฝ่ายบัญชี', 'ฝ่ายบุคคล (HR)', 'ลูกค้า', 'พนักงานรักษาความปลอดภัย'], 1],
  ['การเข้าประชุมที่ดีควรเป็นอย่างไร', ['มาสายได้เล็กน้อย', 'เล่นโทรศัพท์ระหว่างประชุม', 'มาตรงเวลาและเตรียมข้อมูลล่วงหน้า', 'ไม่ต้องอ่านวาระก่อน'], 2],
  ['ข้อมูลส่วนตัวของเพื่อนร่วมงาน เช่น เบอร์โทร ควรทำอย่างไร', ['ให้คนนอกได้ถ้ามีคนขอ', 'โพสต์ในกลุ่มสาธารณะได้', 'ใช้โฆษณาขายของได้', 'ไม่เปิดเผยถ้ายังไม่ได้รับความยินยอม'], 3],
];
const ESSAY = [
  ['เล่าสิ่งที่ได้เรียนรู้มากที่สุดในช่วงที่ผ่านมา และจะนำไปใช้กับงานอย่างไร', 'ตอบตรงคำถาม มีตัวอย่างจากงานจริง และบอกวิธีนำไปใช้ได้ชัดเจน'],
  ['ถ้าพบปัญหาในงานที่แก้เองไม่ได้ คุณจะทำอย่างไร อธิบายเป็นขั้นตอน', 'มีขั้นตอนชัด รู้ว่าควรแจ้งใคร และเสนอทางแก้เบื้องต้น'],
  ['บอกเป้าหมายการทำงานของคุณในเดือนถัดไป 1–2 ข้อ', 'เป้าหมายชัด วัดผลได้ และเกี่ยวกับงานที่ทำ'],
];

export async function demoStatus() {
  const codes = DEMO.map((d) => d.code);
  const [c, people] = await Promise.all([
    one('SELECT count(*)::int n FROM questions WHERE body LIKE $1 AND active', [TAG + '%']),
    q(`SELECT e.emp_code code, e.full_name name, e.link_code pin, a.token, a.status, x.milestone_day milestone
         FROM employees e LEFT JOIN assignments a ON a.employee_id=e.id LEFT JOIN exams x ON x.id=a.exam_id
        WHERE e.emp_code = ANY($1::text[]) ORDER BY e.emp_code, x.milestone_day`, [codes]),
  ]);
  return { questions: c?.n || 0, people };
}

export async function seedDemo() {
  const exams = await q('SELECT id, milestone_day FROM exams ORDER BY milestone_day');
  let questions = 0;
  for (const x of exams) {
    const has = await one('SELECT 1 FROM questions WHERE exam_id=$1 AND body LIKE $2 LIMIT 1', [x.id, TAG + '%']);
    if (has) continue;
    for (const [body, choices, ci] of MC) {
      await q(`INSERT INTO questions (exam_id, qtype, body, choices, correct_index, points) VALUES ($1,'mc',$2,$3,$4,1)`,
        [x.id, TAG + body, JSON.stringify(choices), ci]);
      questions++;
    }
    for (const [body, guide] of ESSAY) {
      await q(`INSERT INTO questions (exam_id, qtype, body, points, guideline) VALUES ($1,'essay',$2,5,$3)`, [x.id, TAG + body, guide]);
      questions++;
    }
  }

  const today = bkkToday();
  const people = [];
  for (const d of DEMO) {
    const start = addDays(today, d.offset);
    let e = await one('SELECT id, link_code FROM employees WHERE emp_code=$1', [d.code]);
    if (!e) {
      e = await one(
        `INSERT INTO employees (emp_code, full_name, department, position, start_date, link_code)
         VALUES ($1,$2,$3,'พนักงานทดลอง',$4,$5) RETURNING id, link_code`,
        [d.code, d.name, d.dept, start, await uniqueLinkCode()]
      );
    } else {
      await q('UPDATE employees SET start_date=$2, active=true, updated_at=now() WHERE id=$1', [e.id, start]);
    }
    const x = exams.find((z) => z.milestone_day === d.milestone);
    let token = null;
    if (x) {
      const { assignment } = await createAssignment(e.id, x.id, today);
      token = assignment.token;
    }
    people.push({ code: d.code, name: d.name, pin: e.link_code, milestone: d.milestone, token });
  }
  return { questions, people };
}

export async function clearDemo() {
  const codes = DEMO.map((d) => d.code);
  // Remove trial assignments first so their answers go too, then the trial questions and employees.
  await q('DELETE FROM assignments WHERE employee_id IN (SELECT id FROM employees WHERE emp_code = ANY($1::text[]))', [codes]);
  const e = await q('DELETE FROM employees WHERE emp_code = ANY($1::text[]) RETURNING id', [codes]);
  const used = await one(`SELECT count(*)::int n FROM answers a JOIN questions x ON x.id=a.question_id WHERE x.body LIKE $1`, [TAG + '%']);
  // A trial question already answered by a real employee is switched off instead of deleted.
  await q(`UPDATE questions SET active=false WHERE body LIKE $1 AND id IN (SELECT question_id FROM answers)`, [TAG + '%']);
  const qs = await q(`DELETE FROM questions WHERE body LIKE $1 AND id NOT IN (SELECT question_id FROM answers) RETURNING id`, [TAG + '%']);
  return { employees: e.length, questions: qs.length, kept: used?.n || 0 };
}
