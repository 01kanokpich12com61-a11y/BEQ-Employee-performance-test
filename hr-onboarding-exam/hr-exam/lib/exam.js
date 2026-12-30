import { q, one, getSetting } from './db';
import { randomToken } from './auth';
import { shuffle, examLink, num, bkkToday, fmtScore, appUrl, examWindow } from './util';
import { push, examCard, text, lineConfigured } from './line';
import { getCalendar, loadPlans, addDays } from './schedule';
import { isAutoType, stageName } from './stage';
import { parseSelect, scoreSelect } from './qselect';
import { keepChoiceOrder, choicePerm } from './choiceref';
import { blocksOf, referencedIds, renumber } from './qrefs';

/**
 * Draw a random question set for an employee and create the assignment.
 * Avoids handing out a set identical to one already given for the same exam.
 * Returns the assignment row, or the existing one if already created.
 */
/** milestone: given for an extra probation round (the same exam again at a later day); default = the exam's own. */
export async function createAssignment(employeeId, examId, dueDate = null, milestone = null) {
  const exam = await one('SELECT * FROM exams WHERE id=$1', [examId]);
  if (!exam) throw new Error('ไม่พบแบบทดสอบ');
  const ms = Number(milestone) || exam.milestone_day;
  const existing = await one('SELECT * FROM assignments WHERE employee_id=$1 AND exam_id=$2 AND milestone_day=$3', [employeeId, examId, ms]);
  if (existing) return { assignment: existing, created: false };
  // Questions still waiting for an answer key are drawn too: those papers are scored once HR sets the key.
  const all = await q('SELECT id, qtype, body, choices, extra, pin, fixed_choices, refs FROM questions WHERE exam_id=$1 AND active ORDER BY id', [examId]);
  // locked questions keep their bank number (position) on every paper; only the others are shuffled and drawn
  const pinned = exam.shuffle === false ? [] : all.filter((x) => x.pin);
  const pool = all.filter((x) => !pinned.includes(x));
  // Linked questions ("จากข้อ 12", "ข้อ 13–15 ใช้ข้อมูลต่อไปนี้") move and are drawn together as one block.
  const blocks = exam.shuffle === false ? pool.map((x) => [x]) : blocksOf(pool);
  const autoN = (bl) => bl.filter((x) => isAutoType(x.qtype)).length;
  // "mc_count" draws from the auto-graded kinds, "essay_count" from the ones HR grades.
  const mcAll = pool.filter((p) => isAutoType(p.qtype)).length;
  const esAll = pool.length - mcAll;
  // draw_all (default): every question in the bank, only the order differs per person. Otherwise draw a subset.
  const pinMc = pinned.filter((p) => isAutoType(p.qtype)).length;
  const nMc = exam.draw_all === false ? Math.max(0, Math.min(exam.mc_count - pinMc, mcAll)) : mcAll;
  const nEs = exam.draw_all === false ? Math.max(0, Math.min(exam.essay_count - (pinned.length - pinMc), esAll)) : esAll;
  if (nMc + nEs + pinned.length === 0) throw new Error(`คลังข้อสอบของ "${exam.title}" ยังไม่มีข้อสอบ`);

  const used = new Set(
    (await q('SELECT set_signature FROM assignments WHERE exam_id=$1', [examId])).map((r) => r.set_signature)
  );

  let picked, sig;
  for (let attempt = 0; attempt < (exam.draw_all === false ? 30 : 1); attempt++) {
    if (exam.draw_all === false) {
      // whole blocks only, as long as they fit the counts still needed
      let needMc = nMc, needEs = nEs;
      picked = [];
      for (const bl of shuffle(blocks)) {
        const m = autoN(bl), e = bl.length - m;
        if (m <= needMc && e <= needEs && (m || e)) { picked.push(bl); needMc -= m; needEs -= e; }
        if (!needMc && !needEs) break;
      }
    } else picked = shuffle(blocks);
    sig = [...picked.flat(), ...pinned].map((x) => x.id).sort((a, b) => a - b).join(',');
    if (!used.has(sig)) break;
  }

  // Bank order (shuffle off): questions as numbered in the bank, choices as written — for questions that refer to others.
  if (exam.shuffle === false) {
    const layout = bankLayout(picked.flat());
    return saveAssignment(exam, employeeId, examId, ms, layout, layout.map((l) => l.q).join(','), dueDate);
  }
  // Blocks of auto-graded questions first, then blocks holding written ones; inside a block, bank order.
  const referenced = referencedIds(all);
  const item = (x) => (x.qtype === 'match'
    ? { q: x.id, p: shuffle((x.extra?.pairs || []).map((_, i) => i)) }
    : x.qtype === 'mc' ? { q: x.id, p: choicePerm(x, referenced.has(x.id)) } : { q: x.id });
  const layout = [
    ...picked.filter((bl) => autoN(bl) === bl.length),
    ...picked.filter((bl) => autoN(bl) < bl.length),
  ].flat().map(item);
  return saveAssignment(exam, employeeId, examId, ms, placePinned(layout, pinned, all), sig, dueDate);
}

/**
 * Put each locked question at its bank number (1-based position among the set's active questions, by id),
 * choices unshuffled; the shuffled questions fill the other places.
 */
export function placePinned(layout, pinned, all) {
  if (!pinned.length) return layout;
  const at = Object.fromEntries(all.map((x, i) => [x.id, i]));
  const ids = new Set(pinned.map((x) => x.id));
  const out = layout.filter((l) => !ids.has(l.q));
  for (const x of [...pinned].sort((a, b) => at[a.id] - at[b.id])) {
    const item = x.qtype === 'mc' ? { q: x.id, p: (x.choices || []).map((_, i) => i) }
      : x.qtype === 'match' ? { q: x.id, p: shuffle((x.extra?.pairs || []).map((_, i) => i)) } : { q: x.id };
    out.splice(Math.min(at[x.id], out.length), 0, item);
  }
  return out;
}

/** HR switched "keep choice order" on a question: papers sent but not opened follow at once. */
export async function rechoiceOpen(questionId) {
  const x = await one('SELECT id, qtype, body, choices, fixed_choices FROM questions WHERE id=$1', [questionId]);
  if (!x || x.qtype !== 'mc') return 0;
  const ref = await one(`SELECT EXISTS (SELECT 1 FROM questions o WHERE o.exam_id=(SELECT exam_id FROM questions WHERE id=$1) AND o.active AND o.refs @> $2::jsonb) r`, [x.id, JSON.stringify([{ id: x.id }])]);
  const open = await q(`SELECT id, layout FROM assignments WHERE status IN ('pending','sent') AND layout @> $1::jsonb`, [JSON.stringify([{ q: x.id }])]);
  for (const a of open) {
    const lay = a.layout.map((l) => (l.q === x.id ? { ...l, p: choicePerm(x, !!ref?.r) } : l));
    await q('UPDATE assignments SET layout=$2 WHERE id=$1', [a.id, JSON.stringify(lay)]);
  }
  return open.length;
}

/** A question was locked or unlocked: move locked questions to their numbers on papers not yet submitted. */
export async function repinOpen(examId) {
  const ex = await one('SELECT shuffle FROM exams WHERE id=$1', [examId]);
  if (!ex || ex.shuffle === false) return 0;
  const all = await q('SELECT id, qtype, choices, extra, pin FROM questions WHERE exam_id=$1 AND active ORDER BY id', [examId]);
  const pinned = all.filter((x) => x.pin);
  const open = await q("SELECT id, layout, status FROM assignments WHERE exam_id=$1 AND status IN ('pending','sent','in_progress')", [examId]);
  for (const a of open) {
    const old = Object.fromEntries(a.layout.map((l) => [l.q, l]));
    const has = new Set(a.layout.map((l) => l.q));
    const mine = pinned.filter((x) => has.has(x.id));
    const keep = a.layout.map((l) => (mine.some((x) => x.id === l.q) ? null : l)).filter(Boolean);
    let lay = placePinned(keep, mine, all);
    if (a.status === 'in_progress') lay = lay.map((l) => old[l.q] || l); // keep choice order for someone part-way through
    await q('UPDATE assignments SET layout=$2 WHERE id=$1', [a.id, JSON.stringify(lay)]);
  }
  return open.length;
}

/** Questions in bank order (by id), choices unshuffled; matching pairs still shuffle their right side. */
export function bankLayout(qs) {
  return [...qs].sort((a, b) => a.id - b.id).map((x) => (x.qtype === 'match'
    ? { q: x.id, p: shuffle((x.extra?.pairs || []).map((_, i) => i)) }
    : x.qtype === 'mc' ? { q: x.id, p: (x.choices || []).map((_, i) => i) } : { q: x.id }));
}

/**
 * The set was switched to bank order: re-order papers not yet submitted (answers are kept by question,
 * so an employee part-way through loses nothing).
 */
export async function relayoutOpen(examId) {
  const open = await q("SELECT id, layout, status FROM assignments WHERE exam_id=$1 AND status IN ('pending','sent','in_progress')", [examId]);
  if (!open.length) return 0;
  const ids = [...new Set(open.flatMap((a) => a.layout.map((l) => l.q)))];
  const qs = Object.fromEntries((await q('SELECT id, qtype, choices, extra FROM questions WHERE id = ANY($1::int[])', [ids])).map((x) => [x.id, x]));
  for (const a of open) {
    const old = Object.fromEntries(a.layout.map((l) => [l.q, l]));
    // someone part-way through keeps their choice order: their saved answers are positions on screen
    const lay = bankLayout(a.layout.map((l) => qs[l.q]).filter(Boolean)).map((l) => (qs[l.q].qtype === 'match' || a.status === 'in_progress' ? old[l.q] : l));
    await q('UPDATE assignments SET layout=$2 WHERE id=$1', [a.id, JSON.stringify(lay)]);
  }
  return open.length;
}

/**
 * Retake (สอบซ่อม): HR reopens a failed paper. The finished attempt is archived (scores and answers),
 * the same questions come back in a new order, and the latest attempt is what reports and evaluations use.
 */
export async function retakeAssignment(assignmentId, { by = 'HR', note = null, dueDays = null } = {}) {
  const a = await one('SELECT a.*, x.due_days FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE a.id=$1', [assignmentId]);
  if (!a) return { ok: false, error: 'ไม่พบรายการ' };
  if (a.status !== 'graded') return { ok: false, error: 'สอบซ่อมได้เมื่อตรวจเสร็จและยืนยันคะแนนแล้ว' };
  if (a.passed !== false) return { ok: false, error: 'สอบซ่อมได้เฉพาะคนที่ไม่ผ่านเกณฑ์' };
  const exam = await one('SELECT * FROM exams WHERE id=$1', [a.exam_id]);
  // same questions, new order (keeping linked groups, locked positions and choice rules)
  const ids = a.layout.map((l) => l.q);
  const all = await q('SELECT id, qtype, body, choices, extra, pin, fixed_choices, refs FROM questions WHERE exam_id=$1 AND active ORDER BY id', [a.exam_id]);
  const mine = await q('SELECT id, qtype, body, choices, extra, pin, fixed_choices, refs FROM questions WHERE id = ANY($1::int[]) ORDER BY id', [ids]);
  const layout = layoutOf(exam, mine, all);
  const days = Math.max(1, Number(dueDays) || Number(a.due_days) || 1);
  const due = addDays(bkkToday(), days - 1);
  // one statement: archive this attempt with its answers, clear them and reopen the paper (a double click does it once)
  const done = await one(
    `WITH arch AS (
       INSERT INTO assignment_attempts (assignment_id, attempt, mc_score, mc_max, essay_score, essay_max, total_score, max_score, passed,
              submitted_at, graded_at, graded_by, hr_checked_by, grader_note, away_count, away_ms, layout, answers, retake_by, retake_note)
       SELECT a.id, a.attempt, a.mc_score, a.mc_max, a.essay_score, a.essay_max, a.total_score, a.max_score, a.passed,
              a.submitted_at, a.graded_at, a.graded_by, a.hr_checked_by, a.grader_note, a.away_count, a.away_ms, a.layout,
              (SELECT COALESCE(json_agg(json_build_object('question_id', an.question_id, 'choice_index', an.choice_index,
                       'essay_text', an.essay_text, 'is_correct', an.is_correct, 'score', an.score, 'max_points', an.max_points,
                       'grader_comment', an.grader_comment)), '[]'::json) FROM answers an WHERE an.assignment_id=a.id),
              $5, $6
         FROM assignments a WHERE a.id=$1 AND a.status='graded' AND a.passed=false AND a.attempt=$7
       RETURNING assignment_id),
     del AS (DELETE FROM answers WHERE assignment_id IN (SELECT assignment_id FROM arch) RETURNING 1)
     UPDATE assignments SET attempt=attempt+1, status='pending', token=$2, layout=$3, due_date=$4::date,
        started_at=NULL, submitted_at=NULL, graded_at=NULL, graded_by=NULL, sent_at=NULL, reminder_sent_at=NULL, notify_error=NULL,
        mc_score=NULL, mc_max=NULL, essay_score=NULL, essay_max=NULL, total_score=NULL, max_score=NULL, passed=NULL,
        grader_note=NULL, hr_pending=false, hr_return_note=NULL, hr_checked_by=NULL, scored_at=NULL,
        key_pending=false, essays_ok=false, result_sent_at=NULL, away_count=0, away_ms=0
      WHERE id IN (SELECT assignment_id FROM arch) RETURNING id, (SELECT count(*) FROM del) n`,
    [a.id, randomToken(), JSON.stringify(layout), due, by, note, a.attempt || 1]
  );
  if (!done) return { ok: false, error: 'ส่งสอบซ่อมไปแล้ว ลองรีเฟรชหน้า' };
  const sent = await sendAssignment(a.id);
  return { ok: true, attempt: (a.attempt || 1) + 1, sent: sent.ok, error: sent.ok ? null : sent.error };
}

/** A paper's layout for the given questions, with the same rules as a new paper. */
function layoutOf(exam, picked, all) {
  if (exam.shuffle === false) return bankLayout(picked);
  const pinned = picked.filter((x) => x.pin);
  const rest = picked.filter((x) => !x.pin);
  const referenced = referencedIds(all);
  const autoN = (bl) => bl.filter((x) => isAutoType(x.qtype)).length;
  const blocks = shuffle(blocksOf(rest));
  const item = (x) => (x.qtype === 'match'
    ? { q: x.id, p: shuffle((x.extra?.pairs || []).map((_, i) => i)) }
    : x.qtype === 'mc' ? { q: x.id, p: choicePerm(x, referenced.has(x.id)) } : { q: x.id });
  const layout = [...blocks.filter((bl) => autoN(bl) === bl.length), ...blocks.filter((bl) => autoN(bl) < bl.length)].flat().map(item);
  return placePinned(layout, pinned, all);
}

/** Earlier attempts of a paper, oldest first. */
export const attemptsOf = (assignmentId) => q('SELECT * FROM assignment_attempts WHERE assignment_id=$1 ORDER BY attempt', [assignmentId]);

async function saveAssignment(exam, employeeId, examId, ms, layout, sig, dueDate) {

  // Deadline = due_before_days working days before the milestone (the day it is sent, by default),
  // so HR can grade and report to management on the milestone day. Never earlier than today.
  if (!dueDate) {
    const emp = await one('SELECT start_date::text AS sd FROM employees WHERE id=$1', [employeeId]);
    if (!emp) throw new Error('ไม่พบพนักงาน');
    dueDate = (await getCalendar()).plan(emp.sd, { ...exam, milestone_day: ms })?.due || bkkToday();
  }
  // a quarterly round can end on its own date ("ถึงวันที่")
  if (exam.close_date && Number(exam.milestone_day) >= 100000) dueDate = String(exam.close_date instanceof Date ? exam.close_date.toISOString() : exam.close_date).slice(0, 10);
  const today = bkkToday();
  if (dueDate < today) dueDate = today;
  const row = await one(
    `INSERT INTO assignments (employee_id, exam_id, milestone_day, token, layout, set_signature, due_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7::date)
     ON CONFLICT (employee_id, exam_id, milestone_day) DO NOTHING RETURNING *`,
    [employeeId, examId, ms, randomToken(), JSON.stringify(layout), sig, dueDate]
  );
  if (!row) {
    const again = await one('SELECT * FROM assignments WHERE employee_id=$1 AND exam_id=$2 AND milestone_day=$3', [employeeId, examId, ms]);
    return { assignment: again, created: false };
  }
  return { assignment: row, created: true };
}

async function log(kind, ok, detail, assignmentId = null, employeeId = null) {
  await q('INSERT INTO notification_log(kind, ok, detail, assignment_id, employee_id) VALUES ($1,$2,$3,$4,$5)', [
    kind, ok, detail ? String(detail).slice(0, 1000) : null, assignmentId, employeeId,
  ]);
}

/** Mark exams as delivered after their cards went out (by push or inside a reply). */
export async function markSent(ids, { reminder = false } = {}) {
  for (const id of ids) {
    if (reminder) await q('UPDATE assignments SET reminder_sent_at=now(), notify_error=NULL WHERE id=$1', [id]);
    else await q(`UPDATE assignments SET sent_at=now(), notify_error=NULL, status = CASE WHEN status='pending' THEN 'sent' ELSE status END WHERE id=$1`, [id]);
    const a = await one('SELECT employee_id FROM assignments WHERE id=$1', [id]);
    await log(reminder ? 'reminder' : 'exam_link', true, null, id, a?.employee_id);
  }
}

/** Exam cards (Flex bubbles) for these assignments, grouped by the employee's LINE. */
async function cardsByPerson(ids, { reminder = false } = {}) {
  if (!ids.length) return [];
  const rows = await q(
    `SELECT a.id, a.employee_id, a.token, a.milestone_day, a.layout, a.status, a.due_date::text AS due, e.full_name, e.line_user_id, x.title, x.time_limit_min
       FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
      WHERE a.id = ANY($1::int[]) AND a.status NOT IN ('submitted','graded','expired') ORDER BY a.milestone_day`,
    [ids]
  );
  const groups = new Map();
  for (const a of rows) {
    const key = a.line_user_id || `none:${a.id}`;
    if (!groups.has(key)) groups.set(key, { to: a.line_user_id, employee_id: a.employee_id, items: [] });
    groups.get(key).items.push({
      id: a.id,
      bubble: examCard({ name: a.full_name, title: a.title, milestone: a.milestone_day, qCount: (a.layout || []).length,
        dueDate: a.due, url: examLink(a.token), reminder, timeLimit: a.time_limit_min }).contents,
      title: a.title,
    });
  }
  return [...groups.values()];
}

/** One LINE message (a card, or a swipeable set of cards) for several exams of the same person. */
export function examMessage(items, reminder = false) {
  const head = reminder ? 'เตือน: แบบทดสอบครบกำหนดวันนี้' : 'ถึงเวลาทำแบบทดสอบแล้ว';
  const bubbles = items.slice(0, 12).map((x) => x.bubble);
  return { type: 'flex', altText: `${head} - ${items.map((x) => x.title).join(', ')}`.slice(0, 390),
    contents: bubbles.length === 1 ? bubbles[0] : { type: 'carousel', contents: bubbles } };
}

/**
 * Send exam cards, one LINE push per person however many exams they have
 * (LINE counts each push per recipient, not per card).
 */
export async function sendBatch(ids, { reminder = false } = {}) {
  const res = { sent: 0, failed: 0, pushes: 0, errors: [] };
  for (const g of await cardsByPerson(ids, { reminder })) {
    let error = null;
    if (!g.to) error = 'พนักงานยังไม่ได้ผูกบัญชี LINE';
    else if (!lineConfigured()) error = 'ยังไม่ได้ตั้งค่า LINE OA';
    if (!error) {
      const r = await push(g.to, examMessage(g.items, reminder));
      res.pushes++;
      if (!r.ok) error = r.error;
    }
    if (error) {
      for (const it of g.items) {
        await q('UPDATE assignments SET notify_error=$2 WHERE id=$1', [it.id, error]);
        await log(reminder ? 'reminder' : 'exam_link', false, error, it.id, g.employee_id);
      }
      res.failed += g.items.length; res.errors.push(error);
    } else {
      await markSent(g.items.map((it) => it.id), { reminder });
      res.sent += g.items.length;
    }
  }
  return res;
}

/** Cards for everything waiting for this employee, to put inside a (free) reply instead of a push. */
export async function waitingCards(employeeId) {
  const rows = await q("SELECT id FROM assignments WHERE employee_id=$1 AND status IN ('pending','sent','in_progress') ORDER BY milestone_day", [employeeId]);
  const groups = await cardsByPerson(rows.map((r) => r.id));
  return groups[0]?.items || [];
}

/** Push the exam link to the employee's LINE. reminder=true sends the reminder variant. */
export async function sendAssignment(assignmentId, { reminder = false } = {}) {
  const a = await one(
    `SELECT a.*, a.due_date::text AS due, e.full_name, e.line_user_id, x.title, x.time_limit_min,
            x.open_time, x.close_time, CASE WHEN x.milestone_day >= 100000 THEN x.exam_date::text END AS exam_on
       FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
      WHERE a.id=$1`,
    [assignmentId]
  );
  if (!a) return { ok: false, error: 'ไม่พบรายการ' };
  if (['submitted', 'graded', 'expired'].includes(a.status)) return { ok: false, error: 'รายการนี้ทำเสร็จแล้ว' };

  let error = null;
  if (!a.line_user_id) error = 'พนักงานยังไม่ได้ผูกบัญชี LINE';
  else if (!lineConfigured()) error = 'ยังไม่ได้ตั้งค่า LINE OA';

  if (!error) {
    const msg = examCard({
      name: a.full_name, title: a.title, milestone: a.milestone_day,
      qCount: (a.layout || []).length, dueDate: a.due, url: examLink(a.token),
      reminder, timeLimit: a.time_limit_min, attempt: a.attempt || 1,
      openTime: a.open_time, closeTime: a.close_time, startDate: a.exam_on,
    });
    const r = await push(a.line_user_id, msg);
    if (!r.ok) error = r.error;
  }

  if (error) {
    await q('UPDATE assignments SET notify_error=$2 WHERE id=$1', [a.id, error]);
    await log(reminder ? 'reminder' : 'exam_link', false, error, a.id, a.employee_id);
    return { ok: false, error };
  }
  if (reminder) {
    await q('UPDATE assignments SET reminder_sent_at=now(), notify_error=NULL WHERE id=$1', [a.id]);
  } else {
    await q(
      `UPDATE assignments SET sent_at=now(), notify_error=NULL,
         status = CASE WHEN status='pending' THEN 'sent' ELSE status END WHERE id=$1`,
      [a.id]
    );
  }
  await log(reminder ? 'reminder' : 'exam_link', true, null, a.id, a.employee_id);
  return { ok: true };
}

/** Load an assignment by token for the employee's exam page (no answer keys). */
export async function loadByToken(token) {
  const a = await one(
    `SELECT a.*, a.due_date::text AS due, e.full_name, e.emp_code, e.department,
            x.title, x.description, x.time_limit_min, x.pass_percent, x.open_time, x.close_time, x.exam_date::text AS exam_on,
            (a.created_at AT TIME ZONE 'Asia/Bangkok')::date::text AS made_on, (a.sent_at AT TIME ZONE 'Asia/Bangkok')::date::text AS sent_on
       FROM assignments a JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id
      WHERE a.token=$1`,
    [token]
  );
  if (!a) return null;
  const ids = a.layout.map((l) => l.q);
  const qs = await q('SELECT id, qtype, body, choices, points, media, extra, refs FROM questions WHERE id = ANY($1::int[])', [ids]);
  const byId = Object.fromEntries(qs.map((x) => [x.id, x]));
  // the number each question has on this paper, so "จากข้อ 12" shows the number the employee actually sees
  const shownNo = Object.fromEntries(a.layout.filter((l) => byId[l.q]).map((l, i) => [l.q, i + 1]));
  const rn = (x, t) => (x.refs?.length ? (typeof t === 'object' && t ? { ...t, t: renumber(t.t, x.refs, shownNo) } : renumber(t, x.refs, shownNo)) : t);
  const questions = a.layout
    .filter((l) => byId[l.q])
    .map((l) => {
      const x = byId[l.q];
      const out = { id: x.id, type: x.qtype, body: rn(x, x.body), points: num(x.points), img: x.media?.img || null, choices: null };
      if (x.qtype === 'mc') out.choices = (l.p || []).map((orig) => rn(x, (x.choices || [])[orig]));
      if (x.qtype === 'match') {
        const pairs = x.extra?.pairs || [];
        out.left = pairs.map((p) => p.l);
        out.right = (l.p || pairs.map((_, i) => i)).map((orig) => pairs[orig]?.r);
      }
      // Underline: the passage with the pickable words, never which ones are right.
      if (x.qtype === 'select') out.segs = parseSelect(x.extra?.text).map((s) => ({ t: s.t, sel: s.sel }));
      return out;
    });
  return { a, questions, window: windowOf(a) };
}

/** The exam window of a loaded paper (see examWindow). */
export function windowOf(a) {
  const startDay = Number(a.milestone_day) >= 100000 && a.exam_on ? a.exam_on : (a.sent_on || a.made_on);
  return examWindow({ startDay, dueDay: a.due, openTime: a.open_time, closeTime: a.close_time });
}

export async function startExam(token) {
  await q(
    `UPDATE assignments SET started_at=COALESCE(started_at, now()),
       status = CASE WHEN status IN ('pending','sent') THEN 'in_progress' ELSE status END
     WHERE token=$1 AND status IN ('pending','sent','in_progress')`,
    [token]
  );
}

/** answers: { [questionId]: displayedChoiceIndex | essayText } */
export async function submitExam(token, answers) {
  const a = await one('SELECT a.*, x.pass_percent, x.title, x.time_limit_min FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE token=$1', [token]);
  if (!a) return { ok: false, error: 'ไม่พบแบบทดสอบ' };
  if (['submitted', 'graded'].includes(a.status)) return { ok: false, error: 'ส่งคำตอบไปแล้ว' };
  if (a.status === 'expired') return { ok: false, error: 'แบบทดสอบนี้ถูกยกเลิกแล้ว' };

  const ids = a.layout.map((l) => l.q);
  const qs = await q('SELECT id, qtype, correct_index, points, extra FROM questions WHERE id = ANY($1::int[])', [ids]);
  const byId = Object.fromEntries(qs.map((x) => [x.id, x]));

  let mcScore = 0, mcMax = 0, esMax = 0, hasEssay = false, keyPending = false;
  const rows = [];
  for (const l of a.layout) {
    const x = byId[l.q];
    if (!x) continue;
    const pts = num(x.points) || 0;
    const raw = answers?.[x.id];
    if (x.qtype === 'mc') {
      mcMax += pts;
      const d = raw === '' || raw === null || raw === undefined ? null : Number(raw);
      const orig = d !== null && Number.isInteger(d) && l.p && d >= 0 && d < l.p.length ? l.p[d] : null;
      // no answer key yet: keep the choice, score it when HR sets the key
      if (x.correct_index === null || x.correct_index === undefined) { keyPending = true; rows.push([x.id, orig, null, null, null, pts, null]); continue; }
      const correct = orig !== null && orig === x.correct_index;
      if (correct) mcScore += pts;
      rows.push([x.id, orig, null, correct, correct ? pts : 0, pts, null]);
    } else if (x.qtype === 'match') {
      // raw: { leftIndex: displayedRightIndex }. Partial credit per correct pair.
      mcMax += pts;
      const n = (x.extra?.pairs || []).length;
      const links = {};
      let good = 0;
      for (let i = 0; i < n; i++) {
        const d = raw && raw[i] !== undefined && raw[i] !== null ? Number(raw[i]) : null;
        const orig = d !== null && Number.isInteger(d) && l.p && d >= 0 && d < l.p.length ? l.p[d] : null;
        links[i] = orig;
        if (orig === i) good++;
      }
      const sc = n ? Math.round((good / n) * pts * 100) / 100 : 0;
      mcScore += sc;
      rows.push([x.id, null, null, good === n, sc, pts, { links }]);
    } else if (x.qtype === 'select') {
      mcMax += pts;
      const r = scoreSelect(parseSelect(x.extra?.text), raw, pts);
      mcScore += r.score;
      rows.push([x.id, null, null, r.perfect, r.score, pts, { picks: r.picks }]);
    } else if (x.qtype === 'draw') {
      // A drawing is graded by HR like an essay; essay_text marks it as "needs HR".
      hasEssay = true;
      esMax += pts;
      const img = typeof raw === 'string' && /^data:image\/(png|jpeg);base64,/.test(raw) && raw.length < 3_000_000 ? raw : null;
      rows.push([x.id, null, img ? '[ภาพวาด]' : '', null, img ? null : 0, pts, img ? { img } : null]);
    } else {
      hasEssay = true;
      esMax += pts;
      const t = typeof raw === 'string' ? raw.slice(0, 10000) : '';
      // An empty essay is scored 0 straight away; filled-in ones wait for HR.
      rows.push([x.id, null, t, null, t.trim() ? null : 0, pts, null]);
    }
  }

  const needsGrading = rows.some((r) => r[2] !== null && r[4] === null);
  const open = needsGrading || keyPending;
  const max = mcMax + esMax;
  const essayScore = needsGrading ? null : hasEssay ? 0 : null;
  const total = open ? null : mcScore + (essayScore || 0);
  const passed = open || !(max > 0) ? null : (total / max) * 100 >= a.pass_percent;
  const answerRows = rows.map((r) => ({
    question_id: r[0], choice_index: r[1], essay_text: r[2], is_correct: r[3], score: r[4], max_points: r[5], answer_json: r[6] || null,
  }));

  // One statement does it all: claim the submission (a double-click can't submit twice), save every answer
  // and the scores. If the connection drops, either everything is saved or nothing is, so the employee can resend.
  const claimed = await one(
    `WITH c AS (
       UPDATE assignments SET status=$3, submitted_at=now(), started_at=COALESCE(started_at, now()),
              graded_at=CASE WHEN $3='graded' THEN now() END, graded_by=CASE WHEN $3='graded' THEN 'ระบบอัตโนมัติ' END,
              mc_score=$4, mc_max=$5, essay_score=$6, essay_max=$7, total_score=$8, max_score=$9, passed=$10,
              key_pending=$11, essays_ok=$12
        WHERE id=$1 AND status NOT IN ('submitted','graded','expired') RETURNING id
     ), ins AS (
       INSERT INTO answers (assignment_id, question_id, choice_index, essay_text, is_correct, score, max_points, answer_json)
       SELECT c.id, r.question_id, r.choice_index, r.essay_text, r.is_correct, r.score, r.max_points, r.answer_json
         FROM c, jsonb_to_recordset($2::jsonb) AS r(question_id int, choice_index int, essay_text text, is_correct boolean,
                                                   score numeric, max_points numeric, answer_json jsonb)
       ON CONFLICT (assignment_id, question_id) DO NOTHING RETURNING 1
     )
     SELECT (SELECT id FROM c) AS id, (SELECT count(*) FROM ins)::int AS n`,
    [a.id, JSON.stringify(answerRows), open ? 'submitted' : 'graded', mcScore, mcMax, essayScore,
      needsGrading ? esMax : hasEssay ? esMax : null, total, max, passed, keyPending, !needsGrading]
  );
  if (!claimed?.id) return { ok: false, error: 'ส่งคำตอบไปแล้ว' };

  // The page submits by itself when time runs out; if answers still arrive well after the limit
  // (page left open offline, timer tampered with), keep them but tell HR.
  if (a.time_limit_min && a.started_at) {
    const over = Math.floor((Date.now() - new Date(a.started_at).getTime()) / 60000) - Number(a.time_limit_min);
    if (over >= 3) await q('UPDATE assignments SET grader_note=$2 WHERE id=$1', [a.id, `⏱ ส่งเกินเวลาที่กำหนด ${over} นาที`]).catch(() => {});
  }
  // Notifications must never turn a saved submission into an error for the employee.
  // no written part: the result goes to the employee with the next morning's run (sendDueResults), not right away
  try { if (needsGrading) await notifyHR(a.id); } catch (e) { console.error('notify after submit', e); }
  return { ok: true, mcScore, mcMax, needsGrading, max };
}

/** HR (or the owner account) finalises scores itself; anyone else's scores wait for HR to confirm. */
export const isHRGrader = (me) => !!me && (me.owner || me.role === 'admin' || me.role === 'hr');

/**
 * Save essay scores. scores: [{answerId, score, comment}]
 * By HR: the paper is graded at once. By anyone else (head, doctor, CEO …): the scores are saved and
 * the paper waits for HR to confirm (hr_pending) — it is not final and not in any report until then.
 */
export async function gradeAssignment(assignmentId, scores, note, grader, { byHR = true } = {}) {
  const a = await one('SELECT a.*, x.pass_percent FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE a.id=$1', [assignmentId]);
  if (!a) return { ok: false, error: 'ไม่พบรายการ' };
  if (!['submitted', 'graded'].includes(a.status)) return { ok: false, error: 'พนักงานยังไม่ได้ส่งคำตอบ' };
  if (!byHR && (a.status === 'graded' || (a.key_pending && a.essays_ok))) return { ok: false, error: 'HR ยืนยันคะแนนชุดนี้แล้ว ถ้าต้องแก้ ติดต่อ HR' };
  if (byHR && a.hr_pending) return { ok: false, error: 'คะแนนชุดนี้ผู้ตรวจให้แล้ว รอ HR กดยืนยันหรือส่งกลับ' };
  const ans = await q('SELECT * FROM answers WHERE assignment_id=$1', [assignmentId]);
  const byId = Object.fromEntries(ans.map((x) => [x.id, x]));
  for (const s of Array.isArray(scores) ? scores : []) {
    const row = byId[s.answerId];
    if (!row || row.essay_text === null) continue;
    // the grader decides each written question's full marks on this paper
    const full = num(s.max);
    if (s.max !== undefined && s.max !== '' && !(full > 0 && full <= 1000)) return { ok: false, error: 'คะแนนเต็มต้องมากกว่า 0' };
    const cap = full > 0 ? full : num(row.max_points);
    let v = num(s.score);
    if (v === null) continue;
    if (v > cap) return { ok: false, error: `คะแนนที่ให้ (${v}) เกินคะแนนเต็ม (${cap})` };
    v = Math.max(0, v);
    await q('UPDATE answers SET score=$2, grader_comment=$3, max_points=$4 WHERE id=$1', [row.id, v, s.comment || null, cap]);
  }
  const fresh = await q('SELECT * FROM answers WHERE assignment_id=$1', [assignmentId]);
  const essays = fresh.filter((x) => x.essay_text !== null);
  if (essays.some((x) => x.score === null)) return { ok: false, error: 'กรุณาให้คะแนนข้ออัตนัยให้ครบทุกข้อ' };
  const essayScore = essays.reduce((s, x) => s + num(x.score), 0);
  const mcScore = num(a.mc_score) || 0;
  const total = mcScore + essayScore;
  // full marks of the written part follow what the grader set
  const essayMax = essays.reduce((s, x) => s + (num(x.max_points) || 0), 0);
  const max = (num(a.mc_max) || 0) + essayMax;
  await q('UPDATE assignments SET essay_max=$2, max_score=$3 WHERE id=$1', [assignmentId, essayMax, max]);
  const passed = max > 0 ? (total / max) * 100 >= a.pass_percent : null;
  const names = `CASE WHEN graded_by IS NULL OR graded_by='ระบบอัตโนมัติ' OR graded_by=$2 THEN $2
                      WHEN position($2 in graded_by) > 0 THEN graded_by ELSE graded_by || ', ' || $2 END`;
  if (!byHR) {
    await q(
      `UPDATE assignments SET hr_pending=true, hr_return_note=NULL, scored_at=now(), grader_note=$3,
         -- several people may grade the same paper (e.g. the head, then the CEO): keep every name
         graded_by = ${names}, essay_score=$4 WHERE id=$1`,
      [assignmentId, grader || 'ผู้ตรวจ', note || null, essayScore]
    );
    return { ok: true, total, max, passed, pendingHR: true };
  }
  if (a.key_pending) {
    // written part is final, but some choices still wait for an answer key: the paper is finished when the key arrives
    await q(
      `UPDATE assignments SET essays_ok=true, grader_note=$3, hr_pending=false, hr_return_note=NULL,
         graded_by = ${names}, hr_checked_by=$2, essay_score=$4 WHERE id=$1`,
      [assignmentId, grader || 'HR', note || null, essayScore]
    );
    await settleKeyPending([assignmentId]);
    return { ok: true, total: null, max, passed: null, keyPending: true };
  }
  const wasGraded = a.status === 'graded';
  await q(
    `UPDATE assignments SET status='graded', graded_at=now(), grader_note=$3, hr_pending=false, hr_return_note=NULL,
       graded_by = ${names}, hr_checked_by=$2, essay_score=$4, total_score=$5, passed=$6 WHERE id=$1`,
    [assignmentId, grader || 'HR', note || null, essayScore, total, passed]
  );
  if (!wasGraded) await notifyResult(assignmentId);
  return { ok: true, total, max, passed };
}

/** HR confirms a grader's scores as they are: the paper becomes graded (final). */
export async function confirmGrading(assignmentId, hrName) {
  const a = await one('SELECT a.*, x.pass_percent FROM assignments a JOIN exams x ON x.id=a.exam_id WHERE a.id=$1', [assignmentId]);
  if (!a) return { ok: false, error: 'ไม่พบรายการ' };
  if (a.status !== 'submitted' || !a.hr_pending) return { ok: false, error: 'รายการนี้ไม่ได้รอ HR ยืนยัน' };
  const essays = await q('SELECT score FROM answers WHERE assignment_id=$1 AND essay_text IS NOT NULL', [assignmentId]);
  if (essays.some((x) => x.score === null)) return { ok: false, error: 'ผู้ตรวจยังให้คะแนนไม่ครบ' };
  const essayScore = essays.reduce((s, x) => s + num(x.score), 0);
  const total = (num(a.mc_score) || 0) + essayScore;
  const max = num(a.max_score) || 0;
  const passed = max > 0 ? (total / max) * 100 >= a.pass_percent : null;
  if (a.key_pending) {
    await q('UPDATE assignments SET essays_ok=true, hr_pending=false, hr_checked_by=$2, essay_score=$3 WHERE id=$1', [assignmentId, hrName || 'HR', essayScore]);
    await settleKeyPending([assignmentId]);
    return { ok: true, total: null, max, passed: null, keyPending: true };
  }
  await q(
    `UPDATE assignments SET status='graded', graded_at=now(), hr_pending=false, hr_checked_by=$2,
       essay_score=$3, total_score=$4, passed=$5 WHERE id=$1`,
    [assignmentId, hrName || 'HR', essayScore, total, passed]
  );
  await notifyResult(assignmentId);
  return { ok: true, total, max, passed };
}

/**
 * HR has just set the answer key of a multiple-choice question: score every paper that was taken while
 * it had none, then finish the papers that no longer wait for anything.
 */
export async function scoreLateKey(questionId) {
  const x = await one("SELECT correct_index FROM questions WHERE id=$1 AND qtype='mc'", [questionId]);
  if (!x || x.correct_index === null) return 0;
  const hit = await q(
    `UPDATE answers an SET is_correct = (an.choice_index IS NOT NULL AND an.choice_index = $2),
            score = CASE WHEN an.choice_index = $2 THEN an.max_points ELSE 0 END
       FROM assignments a WHERE a.id=an.assignment_id AND a.key_pending AND a.status='submitted'
        AND an.question_id=$1 AND an.score IS NULL RETURNING an.assignment_id`,
    [questionId, x.correct_index]
  );
  return settleKeyPending([...new Set(hit.map((r) => r.assignment_id))]);
}

/**
 * The answer key of multiple-choice questions changed: score every submitted paper again with the key as it is now,
 * then recount those papers (total and pass/fail for finished ones). Returns the papers whose score changed.
 * Only this paper's latest attempt is touched; papers still being taken are scored when they are sent in.
 */
export async function rescoreMc({ questionId = null, examId = null }) {
  const hit = await q(
    `UPDATE answers an SET is_correct = (an.choice_index IS NOT NULL AND an.choice_index = qq.correct_index),
            score = CASE WHEN an.choice_index = qq.correct_index THEN an.max_points ELSE 0 END
       FROM questions qq, assignments a
      WHERE an.question_id = qq.id AND a.id = an.assignment_id AND qq.qtype = 'mc' AND qq.correct_index IS NOT NULL
        AND an.essay_text IS NULL AND a.status IN ('submitted', 'graded')
        AND ($1::int IS NULL OR qq.id = $1) AND ($2::int IS NULL OR qq.exam_id = $2)
        AND (an.score IS NULL OR an.is_correct IS DISTINCT FROM (an.choice_index IS NOT NULL AND an.choice_index = qq.correct_index))
      RETURNING an.assignment_id`,
    [questionId, examId]
  );
  const ids = [...new Set(hit.map((r) => r.assignment_id))];
  if (!ids.length) return 0;
  // papers that were waiting for this key may now be complete
  await settleKeyPending(ids);
  await q(
    `UPDATE assignments a SET mc_score = s.mc,
            total_score = CASE WHEN a.status='graded' THEN s.mc + COALESCE(a.essay_score, 0) ELSE a.total_score END,
            passed = CASE WHEN a.status='graded' AND COALESCE(a.max_score, 0) > 0
                          THEN (s.mc + COALESCE(a.essay_score, 0)) * 100.0 / a.max_score >= x.pass_percent ELSE a.passed END
       FROM (SELECT assignment_id, COALESCE(sum(score) FILTER (WHERE essay_text IS NULL), 0) mc FROM answers
              WHERE assignment_id = ANY($1::int[]) GROUP BY assignment_id) s, exams x
      WHERE a.id = s.assignment_id AND x.id = a.exam_id`,
    [ids]
  );
  return ids.length;
}

/** A question waiting for a key was switched off or deleted: it no longer counts on papers still waiting. */
export async function dropLateKey(questionId) {
  const hit = await q(
    `WITH d AS (
       UPDATE answers an SET score=0, max_points=0
         FROM assignments a WHERE a.id=an.assignment_id AND a.key_pending AND a.status='submitted'
          AND an.question_id=$1 AND an.score IS NULL AND an.essay_text IS NULL
       RETURNING an.assignment_id
     ) SELECT assignment_id FROM d`,
    [questionId]
  );
  // max_points was set to 0 above: rebuild each paper's maximum from its answers
  const ids = [...new Set(hit.map((r) => r.assignment_id))];
  if (ids.length) await q(
    `UPDATE assignments a SET mc_max = s.mc, max_score = s.mc + COALESCE(a.essay_max, 0)
       FROM (SELECT assignment_id, sum(max_points) FILTER (WHERE essay_text IS NULL) mc FROM answers
              WHERE assignment_id = ANY($1::int[]) GROUP BY assignment_id) s
      WHERE a.id = s.assignment_id`, [ids]);
  return settleKeyPending(ids);
}

/** Recount the choices of papers that waited for an answer key; finish those with nothing left to wait for. */
export async function settleKeyPending(ids) {
  if (!ids?.length) return 0;
  const rows = await q(
    `SELECT a.id, a.essays_ok, a.essay_score, a.essay_max, a.max_score, a.graded_by, x.pass_percent,
            COALESCE(sum(an.score) FILTER (WHERE an.essay_text IS NULL), 0) mc,
            count(*) FILTER (WHERE an.essay_text IS NULL AND an.score IS NULL)::int open
       FROM assignments a JOIN exams x ON x.id=a.exam_id LEFT JOIN answers an ON an.assignment_id=a.id
      WHERE a.id = ANY($1::int[]) AND a.key_pending AND a.status='submitted'
      GROUP BY a.id, x.pass_percent`,
    [ids]
  );
  let done = 0;
  for (const r of rows) {
    const mc = num(r.mc) || 0;
    if (r.open > 0 || !r.essays_ok) { await q('UPDATE assignments SET mc_score=$2, key_pending=($3 > 0) WHERE id=$1', [r.id, mc, r.open]); continue; }
    const total = mc + (num(r.essay_score) || 0);
    const max = num(r.max_score) || 0;
    const passed = max > 0 ? (total / max) * 100 >= r.pass_percent : null;
    const ok = await one(
      `UPDATE assignments SET mc_score=$2, total_score=$3, passed=$4, key_pending=false, status='graded', graded_at=now(),
              graded_by=COALESCE(graded_by, 'ระบบอัตโนมัติ') WHERE id=$1 AND status='submitted' RETURNING id`,
      [r.id, mc, total, passed]
    );
    // papers with a written part: tell the employee now; choice-only papers go out the next morning
    if (ok) { done++; if (num(r.essay_max) > 0) { try { await notifyResult(r.id); } catch (e) { console.error('notify after key', e); } } }
  }
  return done;
}

/** HR disagrees: the paper goes back to the grader's list with HR's note. Scores stay as a starting point. */
export async function returnGrading(assignmentId, note) {
  if (!String(note || '').trim()) return { ok: false, error: 'กรุณาเขียนหมายเหตุถึงผู้ตรวจ' };
  const r = await one("UPDATE assignments SET hr_pending=false, hr_return_note=$2 WHERE id=$1 AND status='submitted' AND hr_pending RETURNING id", [assignmentId, String(note).trim().slice(0, 1000)]);
  return r ? { ok: true } : { ok: false, error: 'รายการนี้ไม่ได้รอ HR ยืนยัน' };
}

/** Tell registered HR LINE accounts that an exam needs grading. */
export async function notifyHR(assignmentId) {
  // Off by default: HR gets one summary a day at 17:00 instead (saves LINE messages).
  if (!lineConfigured() || (await getSetting('hr_alert_each', '0')) !== '1') return;
  const hr = await q("SELECT line_user_id FROM hr_recipients WHERE role='hr'");
  if (!hr.length) return;
  const a = await one(
    `SELECT a.id, a.milestone_day, e.full_name, e.emp_code, x.title FROM assignments a
       JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id WHERE a.id=$1`,
    [assignmentId]
  );
  const msg = text(
    `📥 มีข้อสอบรอตรวจ\n${a.full_name} (${a.emp_code})\n${a.title}\nตรวจได้ที่: ${appUrl()}/admin/grading/${a.id}`
  );
  for (const h of hr) {
    const r = await push(h.line_user_id, msg);
    await log('hr_alert', r.ok, r.error, a.id, null);
  }
}

/** Optionally send the employee their result (setting notify_result = '1'). */
export async function notifyResult(assignmentId) {
  // handled once: sent, or skipped because the setting is off / no LINE (so turning it on later sends no backlog)
  const claim = await one('UPDATE assignments SET result_sent_at=now() WHERE id=$1 AND result_sent_at IS NULL RETURNING id', [assignmentId]);
  if (!claim) return;
  if ((await getSetting('notify_result', '0')) !== '1' || !lineConfigured()) return;
  const a = await one(
    `SELECT a.*, e.line_user_id, e.full_name, x.title FROM assignments a
       JOIN employees e ON e.id=a.employee_id JOIN exams x ON x.id=a.exam_id WHERE a.id=$1`,
    [assignmentId]
  );
  if (!a?.line_user_id) return;
  const r = await push(
    a.line_user_id,
    text(
      `✅ ผลแบบทดสอบ: ${a.title}\nคะแนน ${fmtScore(a.total_score)} / ${fmtScore(a.max_score)}\nผล: ${
        a.passed ? 'ผ่านเกณฑ์' : 'ยังไม่ผ่านเกณฑ์'
      }${a.grader_note ? `\nความเห็นจาก HR: ${a.grader_note}` : ''}`
    )
  );
  await log('result', r.ok, r.error, a.id, a.employee_id);
}

/** 09:00: results of papers finished before today that were not sent yet (choice-only papers). */
export async function sendDueResults() {
  const rows = await q(
    `SELECT id FROM assignments WHERE status='graded' AND result_sent_at IS NULL
        AND (graded_at AT TIME ZONE 'Asia/Bangkok')::date < (now() AT TIME ZONE 'Asia/Bangkok')::date
        AND graded_at > now() - interval '14 days' ORDER BY graded_at`
  );
  let n = 0;
  for (const r of rows) { try { await notifyResult(r.id); n++; } catch (e) { console.error('result', e); } }
  return n;
}

/**
 * Daily job (09:00):
 *  1. on working days, send each exam `send_before_days` working days before its milestone
 *     (default 1: sent on working day 6, done that day, HR reports on working day 7)
 *  2. retry unsent
 *  3. on the milestone day, send the results report to management (CEO/COO)
 * The afternoon job (runAfternoon) reminds employees who haven't submitted and warns HR about tomorrow's reports.
 * graceDays: how many days after a milestone an exam is still created automatically for late-added staff.
 */
export async function runDaily({ dryRun = false } = {}) {
  const grace = Number(await getSetting('grace_days', '3'));
  const summary = { today: bkkToday(), created: 0, sent: 0, failed: 0, reminders: 0, errors: [], items: [] };

  // Calendar-day exams go out every day, weekends included. Working-day exams only on working days.
  // Exams marked auto_send=false (the day-1 exam) are sent by HR by hand.
  const { cal, today, rows } = await loadPlans();
  const due = rows
    .filter((r) => !r.a && r.x.auto_send !== false && r.x.mode !== 'hr' && (r.x.count_mode !== 'work' || cal.isWork(today)))
    // a quarterly round with an end date ("ถึงวันที่") keeps going out until that day
    .filter((r) => {
      const end = r.x.close_date ? String(r.x.close_date instanceof Date ? r.x.close_date.toISOString() : r.x.close_date).slice(0, 10) : null;
      const last = end && Number(r.x.milestone_day) >= 100000 && end > addDays(r.plan.report, grace) ? end : addDays(r.plan.report, grace);
      return today >= r.plan.send && today <= last;
    })
    .map((r) => ({ employee_id: r.e.id, full_name: r.e.full_name, exam_id: r.x.id, title: r.x.ext ? `${r.x.title} (ยืดทดลองงาน ${r.x.milestone_day} วัน)` : r.x.title, due: r.plan.due, ms: r.x.ext || r.x.repeat ? r.x.milestone_day : null }));
  const toSend = [];
  for (const d of due) {
    summary.items.push(`${d.full_name}: ${d.title}`);
    if (dryRun) continue;
    try {
      const { assignment, created } = await createAssignment(d.employee_id, d.exam_id, d.due, d.ms);
      if (created) summary.created++;
      toSend.push(assignment.id);
    } catch (e) {
      summary.errors.push(`${d.full_name} / ${d.title}: ${e.message}`);
    }
  }
  if (dryRun) return summary;

  // Plus anything that could not be sent before (e.g. the employee linked LINE later).
  const unsent = await q(
    `SELECT a.id FROM assignments a JOIN employees e ON e.id=a.employee_id
      WHERE a.status='pending' AND e.active AND e.line_user_id IS NOT NULL`
  );
  for (const u of unsent) if (!toSend.includes(u.id)) toSend.push(u.id);
  // One push per person, even when someone has several exams today.
  try {
    const r = await sendBatch(toSend);
    summary.sent += r.sent; summary.failed += r.failed; summary.pushes = r.pushes;
    summary.errors.push(...r.errors.slice(0, 5));
  } catch (e) { summary.errors.push(`ส่งแบบทดสอบ: ${e.message}`); }

  try { summary.results = await sendDueResults(); } catch (e) { summary.errors.push('แจ้งผลพนักงาน: ' + e.message); }
  const { sendDueExecReports } = await import('./report');
  try { summary.reports = await sendDueExecReports(); } catch (e) { summary.errors.push('รายงานผู้บริหาร: ' + e.message); }
  // Month stages: on the day before the appraisal, tell the employee the appointment and push graders to finish.
  try { summary.appointments = await notifyAppointments({ cal, today, rows }); } catch (e) { summary.errors.push('แจ้งนัดประเมิน: ' + e.message); }
  try { summary.gradersUrgent = await notifyGraders({ morning: true, rows, today }); } catch (e) { summary.errors.push('แจ้งผู้ตรวจ: ' + e.message); }
  return summary;
}

/** Afternoon job (17:00): nudge anyone whose exam is due today and not yet submitted, then brief HR. */
export async function runAfternoon() {
  const summary = { reminders: 0, errors: [] };
  const remind = await q(
    `SELECT a.id FROM assignments a JOIN employees e ON e.id=a.employee_id
      WHERE a.status IN ('sent','in_progress') AND a.reminder_sent_at IS NULL AND e.active
        AND e.line_user_id IS NOT NULL
        -- only on the due day itself (no reminder once it is overdue), and not for a paper sent within the last hour
        AND a.due_date = (now() AT TIME ZONE 'Asia/Bangkok')::date
        AND (a.sent_at IS NULL OR a.sent_at < now() - interval '1 hour')`
  );
  if ((await getSetting('remind_employee', '1')) !== '0') {
    try {
      const r = await sendBatch(remind.map((x) => x.id), { reminder: true });
      summary.reminders = r.sent;
    } catch (e) { summary.errors.push(`เตือนพนักงาน: ${e.message}`); }
  }
  const { warnHRBeforeReport } = await import('./report');
  try { summary.hrWarned = await warnHRBeforeReport(); } catch (e) { summary.errors.push('แจ้ง HR: ' + e.message); }
  try { summary.gradersNotified = await notifyGraders(); } catch (e) { summary.errors.push('แจ้งผู้ตรวจ: ' + e.message); }
  return summary;
}

const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const TH_MONTHS_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
/** "วันพุธที่ 25 พฤศจิกายน 2569" */
export function thLongDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `วัน${TH_DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}ที่ ${d} ${TH_MONTHS_FULL[m - 1]} ${y + 543}`;
}
const honorific = (n) => (/^(คุณ|หมอ|นพ|พญ|ดร)/.test(n) ? n : `คุณ${n}`);

/** Written answers whose grading deadline (the day before the appraisal) is today or already passed. */
function urgentIds(rows, today) {
  return rows.filter((r) => r.a?.status === 'submitted' && !r.a?.hr_pending && !r.a?.essays_ok && r.plan.grade && r.plan.grade <= today).map((r) => r.a.id);
}

/**
 * LINE summary to each grader with written answers waiting, at most once per run kind a day.
 * 17:00 (default): everyone with work waiting. 09:00 (morning): only graders with papers that must be
 * graded today because the appraisal is tomorrow.
 */
export async function notifyGraders({ morning = false, rows = null, today = bkkToday() } = {}) {
  if (!lineConfigured()) return 0;
  const { GRADERS_OF_X } = await import('./graders');
  const urgent = urgentIds(rows || (await loadPlans()).rows, today);
  if (morning && !urgent.length) return 0;
  const people = await q(
    `SELECT u.id, u.display_name, u.line_user_id, count(a.id)::int n,
            count(a.id) FILTER (WHERE a.id = ANY($1::int[]))::int urgent,
            string_agg(DISTINCT COALESCE(x.department, '-'), ', ') depts
       FROM admin_users u
       JOIN assignments a ON a.status='submitted' AND NOT a.hr_pending AND NOT a.essays_ok
       JOIN exams x ON x.id=a.exam_id
      WHERE u.active AND u.line_user_id IS NOT NULL AND u.id = ANY(${GRADERS_OF_X})
      GROUP BY u.id`,
    [urgent]
  );
  const kind = morning ? 'grader_urgent' : 'grader_digest';
  // 17:00 also counts evaluations waiting for this person's signature (หัวหน้าชั้นต้น / ชั้นสูงสุด), in the same message
  const evals = morning ? {} : await (await import('./evalFlow')).evalCountsByUser().catch(() => ({}));
  const extra = Object.keys(evals).map(Number).filter((id) => !people.some((p) => p.id === id));
  if (extra.length) {
    people.push(...(await q(`SELECT id, display_name, line_user_id, 0 n, 0 urgent, '' depts FROM admin_users WHERE id = ANY($1::int[]) AND active AND line_user_id IS NOT NULL`, [extra])));
  }
  const { card, para, fact } = await import('./lineCards');
  let n = 0;
  for (const u of people) {
    const ev = evals[u.id] || 0;
    if (morning && !u.urgent) continue;
    if (!u.n && !ev) continue;
    if (await one('SELECT 1 FROM notification_log WHERE kind=$1 AND detail LIKE $2 LIMIT 1', [kind, `${today} #${u.id} %`])) continue;
    const body = [];
    if (u.n) body.push(fact('ข้อเขียนรอตรวจ', `${u.n} ชุด`));
    if (u.urgent) body.push(fact('ต้องเสร็จวันนี้', `${u.urgent} ชุด (ก่อนวันนัดประเมิน)`, { color: '#B4402F' }));
    if (ev) body.push(fact('แบบประเมินรอคุณเซ็น', `${ev} คน`));
    if (u.n && u.depts) body.push(fact('แผนก', u.depts));
    body.push(para(ev && !u.n ? 'เปิดดู ให้คะแนน เขียนความเห็น แล้วเซ็นบนจอได้เลย' : 'ตรวจแล้วระบบรวมคะแนนและส่งรายงานให้ HR อัตโนมัติ', { color: '#7A7A62', size: 'xs' }));
    const buttons = [];
    if (u.n) buttons.push({ label: 'เปิดหน้าตรวจข้อสอบ', uri: `${appUrl()}/admin/grading` });
    if (ev) buttons.push({ label: 'เปิดแบบประเมิน', uri: `${appUrl()}/admin/review` });
    const r = await push(u.line_user_id, card({
      kicker: u.urgent ? 'ข้อเขียนต้องตรวจให้เสร็จวันนี้' : u.n ? 'ข้อเขียนรอตรวจ' : 'แบบประเมินรอคุณ', title: honorific(u.display_name),
      body, buttons,
      altText: u.urgent ? `ข้อเขียน ${u.urgent} ชุดต้องตรวจให้เสร็จวันนี้` : [u.n && `ข้อเขียนรอตรวจ ${u.n} ชุด`, ev && `แบบประเมินรอคุณ ${ev} คน`].filter(Boolean).join(' · '),
    }));
    await log(kind, r.ok, `${today} #${u.id} ${u.display_name}: ${u.n} ชุด${u.urgent ? ` (ด่วน ${u.urgent})` : ''}${ev ? ` · ประเมิน ${ev}` : ''}${r.ok ? '' : ' · ' + r.error}`);
    if (r.ok) n++;
  }
  return n;
}

/**
 * 09:00 on the day before the appraisal (month stages): tell each employee the appointment date and time.
 * One push per person; never twice for the same appointment.
 */
export async function notifyAppointments({ rows, today }) {
  if (!lineConfigured()) return 0;
  const time = (await getSetting('appt_time', '16:00')) || '16:00';
  const place = (await getSetting('appt_place', '')).trim();
  const { card, para, fact } = await import('./lineCards');
  let n = 0;
  for (const r of rows) {
    if (!r.plan.appt || r.plan.grade !== today || !r.e.active || !r.e.line_user_id) continue;
    const key = `${r.plan.appt} E${r.e.id} M${r.x.milestone_day}`;
    if (await one("SELECT 1 FROM notification_log WHERE kind='appointment' AND detail LIKE $1 LIMIT 1", [`${key}%`])) continue;
    const body = [fact('วันที่', thLongDate(r.plan.appt)), fact('เวลา', `${time} น. เป็นต้นไป`)];
    if (place) body.push(fact('สถานที่', place));
    body.push(para('กรุณามาตามเวลานัด หากติดธุระหรือมีเหตุจำเป็น กรุณาแจ้งฝ่าย HR ล่วงหน้า', { color: '#7A7A62', size: 'xs' }));
    const stage = stageName(r.x.milestone_day).replace(/^แบบทดสอบ\s*/, '');
    const res = await push(r.e.line_user_id, card({
      kicker: 'นัดหมายประเมินผล', title: `ประเมินผลงาน ${stage}`, sub: `คุณ${r.e.full_name}`, body,
      altText: `นัดหมายประเมิน ${stage}: ${thLongDate(r.plan.appt)} เวลา ${time} น.`,
    }));
    await log('appointment', res.ok, `${key} ${r.e.full_name}${res.ok ? '' : ' · ' + res.error}`, r.a?.id || null, r.e.id);
    if (res.ok) n++;
  }
  return n;
}

/**
 * Results HR records by hand (Q&A, Present, Role Play …): one graded assignment per employee.
 * rows: [{ employee_id, score, note }] — an empty score clears nothing and is skipped.
 */
export async function recordResults(examId, rows, grader = 'HR') {
  const exam = await one('SELECT id, milestone_day, pass_percent, full_score, exam_date::text AS exam_on FROM exams WHERE id=$1', [examId]);
  if (!exam) throw new Error('ไม่พบชุดประเมิน');
  const full = num(exam.full_score) || 100;
  let saved = 0;
  for (const r of rows || []) {
    const s = num(r.score);
    if (s === null || !Number.isFinite(s)) continue;
    const score = Math.max(0, Math.min(full, s));
    const passed = (score / full) * 100 >= exam.pass_percent;
    const note = String(r.note || '').trim().slice(0, 2000) || null;
    await q(
      `INSERT INTO assignments (employee_id, exam_id, milestone_day, token, layout, set_signature, status, due_date,
                                started_at, submitted_at, graded_at, graded_by, total_score, max_score, passed, grader_note)
       VALUES ($1,$2,$3,$4,'[]'::jsonb,'hr','graded',COALESCE($5::date, (now() AT TIME ZONE 'Asia/Bangkok')::date),
               now(), now(), now(), $6, $7, $8, $9, $10)
       ON CONFLICT (employee_id, exam_id, milestone_day) DO UPDATE SET status='graded', graded_at=now(), graded_by=$6,
         total_score=$7, max_score=$8, passed=$9, grader_note=$10, submitted_at=COALESCE(assignments.submitted_at, now())`,
      [r.employee_id, exam.id, exam.milestone_day, randomToken(), exam.exam_on, grader, score, full, passed, note]
    );
    saved++;
  }
  return { saved };
}
