import { cache } from 'react';
import { PROBATION, monthsToDay } from './stage';
import { neon } from '@neondatabase/serverless';

let _sql;
export function sql() {
  // Local testing only: LOCAL_PG points at a plain Postgres (never set on Vercel).
  if (!_sql && process.env.LOCAL_PG && process.env.NODE_ENV !== 'production') {
    const { createRequire } = require('node:module');
    const mod = 'pg';
    const { Pool } = createRequire(`${process.cwd()}/package.json`)(mod);
    const pool = new Pool({ connectionString: process.env.LOCAL_PG });
    _sql = { query: async (t, p) => (await pool.query(t, p)).rows };
  }
  if (!_sql) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    _sql = neon(process.env.DATABASE_URL);
  }
  return _sql;
}

// Holidays preloaded on first run (Bank of Thailand list for 2570 + 31 Dec 2569). HR edits them in Settings.
const HOLIDAYS = [
  ['2026-12-31', 'วันสิ้นปี'], ['2027-01-01', 'วันขึ้นปีใหม่'], ['2027-02-22', 'ชดเชยวันมาฆบูชา'],
  ['2027-04-06', 'วันจักรี'], ['2027-04-13', 'วันสงกรานต์'], ['2027-04-14', 'วันสงกรานต์'], ['2027-04-15', 'วันสงกรานต์'],
  ['2027-05-03', 'ชดเชยวันแรงงาน'], ['2027-05-04', 'วันฉัตรมงคล'], ['2027-05-20', 'วันวิสาขบูชา'],
  ['2027-06-03', 'วันเฉลิมพระชนมพรรษาสมเด็จพระราชินี'], ['2027-07-19', 'ชดเชยวันอาสาฬหบูชา'],
  ['2027-07-28', 'วันเฉลิมพระชนมพรรษาพระบาทสมเด็จพระเจ้าอยู่หัว'], ['2027-08-12', 'วันแม่แห่งชาติ'],
  ['2027-10-13', 'วันนวมินทรมหาราช'], ['2027-10-25', 'ชดเชยวันปิยมหาราช'], ['2027-12-06', 'ชดเชยวันพ่อแห่งชาติ'],
  ['2027-12-10', 'วันรัฐธรรมนูญ'], ['2027-12-31', 'วันสิ้นปี'],
];

let _schema;
/** One-time upgrades for databases created by an older setup.sql. Runs once per server instance. */
/**
 * Create the stages a department is missing: day 1 … 119 and the 1-year round. Settings only, empty banks.
 * `s` is a raw query runner (used inside the migration, before q() is ready).
 */
export async function seedDepartmentExams(s, name, { audience = false } = {}) {
  const staffOnly = audience ? " AND audience='staff'" : ''; // the column exists once schema v29 has run
  for (const st of PROBATION) {
    await s.query(
      `INSERT INTO exams (milestone_day, title, description, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days, count_mode, auto_send, department)
       SELECT $1, $2, NULL, $3, $4, 70, 1, $5, $5, $8, $6, $7
        WHERE NOT EXISTS (SELECT 1 FROM exams WHERE department=$7 AND milestone_day=$1${staffOnly})`,
      [st.d, st.title, st.mc, st.es, st.send ?? 1, st.auto !== false, name, st.mode || 'calendar']
    );
  }
  await s.query(
    `INSERT INTO exams (milestone_day, title, description, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days, count_mode, auto_send, department)
     SELECT $1, 'แบบทดสอบประเมิน รอบ 1 ปี', NULL, 20, 2, 70, 1, 1, 1, 'calendar', true, $2
      WHERE NOT EXISTS (SELECT 1 FROM exams WHERE department=$2 AND milestone_day >= 360${staffOnly})`,
    [monthsToDay(12), name]
  );
}

function ensureSchema() {
  if (!_schema) {
    _schema = (async () => {
      const s = sql();
      const v = await s.query("SELECT value FROM settings WHERE key='schema_v'").catch(() => []);
      const ver = Number(v[0]?.value || 0);
      if (ver >= 32) return;
      if (ver < 3) {
        await s.query('CREATE TABLE IF NOT EXISTS holidays (d DATE PRIMARY KEY, name TEXT NOT NULL)');
        await s.query("ALTER TABLE exams ADD COLUMN IF NOT EXISTS count_mode TEXT NOT NULL DEFAULT 'calendar'");
        await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS auto_send BOOLEAN NOT NULL DEFAULT true');
        // Day-1 exam: done on the first day at work; HR sends it by hand at orientation.
        await s.query(
          `INSERT INTO exams (milestone_day, title, description, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days, count_mode, auto_send)
           SELECT 1, 'แบบทดสอบวันแรก: ปฐมนิเทศ', 'ทดสอบความเข้าใจหลังปฐมนิเทศวันแรก', 10, 1, 70, 0, 0, 0, 'calendar', false
            WHERE NOT EXISTS (SELECT 1 FROM exams WHERE milestone_day=1)`
        );
        const n = await s.query('SELECT count(*)::int n FROM holidays');
        if (!n[0].n) {
          await s.query(
            'INSERT INTO holidays (d, name) SELECT * FROM unnest($1::date[], $2::text[]) ON CONFLICT DO NOTHING',
            [HOLIDAYS.map((h) => h[0]), HOLIDAYS.map((h) => h[1])]
          );
        }
      }
      if (ver === 3) {
        // v4: the trial-data feature was removed; clear anything it created (DEMO employees, [ตัวอย่าง] questions).
        await s.query("DELETE FROM assignments WHERE employee_id IN (SELECT id FROM employees WHERE emp_code IN ('DEMO01','DEMO02'))");
        await s.query("DELETE FROM employees WHERE emp_code IN ('DEMO01','DEMO02')");
        await s.query("UPDATE questions SET active=false WHERE body LIKE '[ตัวอย่าง] %' AND id IN (SELECT question_id FROM answers)");
        await s.query("DELETE FROM questions WHERE body LIKE '[ตัวอย่าง] %' AND id NOT IN (SELECT question_id FROM answers)");
      }
      if (ver < 9) {
      // v5: exam sets per department. department NULL = the shared set used by every department without its own.
      await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS department TEXT');
      await s.query('ALTER TABLE exams DROP CONSTRAINT IF EXISTS exams_milestone_day_key');
      await s.query("CREATE UNIQUE INDEX IF NOT EXISTS exams_dept_milestone ON exams ((COALESCE(department, '')), milestone_day)");
      // v6: departments are first-class and there is no shared set; HR adds every department and its exams.
      await s.query('CREATE TABLE IF NOT EXISTS departments (id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now())');
      // Old shared sets: drop the empty, never-used ones; park anything with questions or results under one department.
      await s.query(`DELETE FROM exams x WHERE x.department IS NULL
                       AND NOT EXISTS (SELECT 1 FROM questions qq WHERE qq.exam_id=x.id)
                       AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.exam_id=x.id)`);
      await s.query(`UPDATE exams SET department='ยังไม่ระบุแผนก' WHERE department IS NULL`);
      await s.query(`INSERT INTO departments (name) SELECT DISTINCT department FROM exams WHERE department IS NOT NULL ON CONFLICT (name) DO NOTHING`);
      // Every department gets the full probation path (day 1 … 119) and its first 6-monthly round (1 year).
      const depts = await s.query('SELECT name FROM departments');
      for (const d of depts) await seedDepartmentExams(s, d.name);
      // v7: quarterly cycle, HR-recorded assessments, new question types (pictures, matching, underline, drawing).
      await s.query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS cycle TEXT NOT NULL DEFAULT 'half'");
      await s.query("ALTER TABLE exams ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'online'");
      await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS exam_date DATE');
      await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS format TEXT');
      await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS full_score NUMERIC NOT NULL DEFAULT 100');
      await s.query('ALTER TABLE questions ADD COLUMN IF NOT EXISTS media JSONB');
      await s.query('ALTER TABLE questions ADD COLUMN IF NOT EXISTS extra JSONB');
      await s.query('ALTER TABLE questions DROP CONSTRAINT IF EXISTS questions_qtype_check');
      await s.query("ALTER TABLE questions ADD CONSTRAINT questions_qtype_check CHECK (qtype IN ('mc','essay','match','select','draw'))");
      await s.query('ALTER TABLE answers ADD COLUMN IF NOT EXISTS answer_json JSONB');
      // v8: by default everyone answers every question in the bank, each in their own shuffled order.
      await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS draw_all BOOLEAN NOT NULL DEFAULT true');
      // v9: probation evaluation forms (7/30/60/90/119 days) that HR fills in and prints.
      await s.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS nickname TEXT');
      await s.query(`CREATE TABLE IF NOT EXISTS evaluations (
        employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
        stage INT NOT NULL,
        absent NUMERIC, personal NUMERIC, sick NUMERIC, other NUMERIC, warnings INT,
        ratings JSONB NOT NULL DEFAULT '[]',
        result TEXT CHECK (result IN ('fail','continue')),
        comments JSONB NOT NULL DEFAULT '{}',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (employee_id, stage))`);
      }
      // v10: the company's own PDF evaluation form, with the boxes HR places on it.
      await s.query(`CREATE TABLE IF NOT EXISTS eval_form (
        id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        file_name TEXT, pages JSONB NOT NULL DEFAULT '[]', fields JSONB NOT NULL DEFAULT '[]',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
      await s.query('CREATE TABLE IF NOT EXISTS eval_form_pages (page INT PRIMARY KEY, mime TEXT NOT NULL, img TEXT NOT NULL)');
      // v11: back-office accounts (admin, HR, COO, CEO), each with their own password.
      await s.query(`CREATE TABLE IF NOT EXISTS admin_users (
        id SERIAL PRIMARY KEY, username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin','hr','coo','ceo')), pass_hash TEXT NOT NULL,
        session_ver INT NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_login_at TIMESTAMPTZ)`);
      await s.query('ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS updated_by TEXT');
      await s.query("INSERT INTO settings(key,value) VALUES('schema_v','11') ON CONFLICT(key) DO UPDATE SET value='11'");
      // v12: graders — heads who grade written answers for their departments (or for chosen exam sets).
      await s.query('ALTER TABLE admin_users DROP CONSTRAINT IF EXISTS admin_users_role_check');
      await s.query("ALTER TABLE admin_users ADD CONSTRAINT admin_users_role_check CHECK (role IN ('admin','hr','coo','ceo','grader'))");
      await s.query('ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS line_user_id TEXT');
      await s.query('ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS line_code TEXT');
      await s.query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS graders INT[] NOT NULL DEFAULT '{}'");
      await s.query("ALTER TABLE exams ADD COLUMN IF NOT EXISTS graders INT[] NOT NULL DEFAULT '{}'");
      await s.query("INSERT INTO settings(key,value) VALUES('schema_v','12') ON CONFLICT(key) DO UPDATE SET value='12'");
      if (ver < 13) {
        // v13: 30/60/90-day stages count whole months, stepping back one day: start 26 Oct → appraisal 25 Nov,
        // exam 23 Nov (done that day), written answers graded and the employee told on 24 Nov.
        await s.query(`UPDATE exams SET count_mode='month', send_before_days=2, due_before_days=2
                        WHERE milestone_day IN (30, 60, 90) AND count_mode='calendar'`);
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','13') ON CONFLICT(key) DO UPDATE SET value='13'");
      }
      if (ver < 14) {
        // v14: the 60/90/119-day form also has ผ่าน
        await s.query('ALTER TABLE evaluations DROP CONSTRAINT IF EXISTS evaluations_result_check');
        await s.query("ALTER TABLE evaluations ADD CONSTRAINT evaluations_result_check CHECK (result IN ('pass','fail','continue'))");
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','14') ON CONFLICT(key) DO UPDATE SET value='14'");
      }
      if (ver < 15) {
        // v15: document numbers on printed evaluation forms, FM-HR-BEQ-<พ.ศ. yy><mm>-<running no. in that month>.
        // Issued once per employee and form (7 = ระยะ 7 วัน, 30 = 30–119 วัน) so a reprint keeps its number.
        await s.query(`CREATE TABLE IF NOT EXISTS eval_docs (
          employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          form SMALLINT NOT NULL CHECK (form IN (7, 30)),
          yymm TEXT NOT NULL, seq INT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (employee_id, form), UNIQUE (yymm, seq))`);
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','15') ON CONFLICT(key) DO UPDATE SET value='15'");
      }
      if (ver < 16) {
        // v16: form 1 = every round (7–119 days) on one sheet
        await s.query('ALTER TABLE eval_docs DROP CONSTRAINT IF EXISTS eval_docs_form_check');
        await s.query('ALTER TABLE eval_docs ADD CONSTRAINT eval_docs_form_check CHECK (form IN (1, 7, 30))');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','16') ON CONFLICT(key) DO UPDATE SET value='16'");
      }
      if (ver < 17) {
        // v17: every round also prints alone (form = its day). The 30–119 sheet, form 30 until now, becomes form 2.
        await s.query('ALTER TABLE eval_docs DROP CONSTRAINT IF EXISTS eval_docs_form_check');
        await s.query('UPDATE eval_docs SET form=2 WHERE form=30');
        await s.query('ALTER TABLE eval_docs ADD CONSTRAINT eval_docs_form_check CHECK (form IN (1, 2, 7, 30, 60, 90, 119))');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','17') ON CONFLICT(key) DO UPDATE SET value='17'");
      }
      if (ver < 18) {
        // v18: evaluation passes from person to person (employee → หัวหน้าชั้นต้น → employee signs → หัวหน้าชั้นสูงสุด
        // → employee signs → HR). Each person's scores, result and drawn signature are kept separately.
        await s.query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS sup1 INT[] NOT NULL DEFAULT '{}'");
        await s.query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS sup2 INT[] NOT NULL DEFAULT '{}'");
        await s.query('ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS flow TEXT');
        await s.query('ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS flow_at TIMESTAMPTZ');
        await s.query("ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS scores JSONB NOT NULL DEFAULT '{}'");
        await s.query("ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS results JSONB NOT NULL DEFAULT '{}'");
        await s.query("ALTER TABLE evaluations ADD COLUMN IF NOT EXISTS signs JSONB NOT NULL DEFAULT '{}'");
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','18') ON CONFLICT(key) DO UPDATE SET value='18'");
      }
      if (ver < 19) {
        // v19: executives (and anyone HR marks) get no exams and so no probation evaluation.
        await s.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS no_exam BOOLEAN NOT NULL DEFAULT false');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','19') ON CONFLICT(key) DO UPDATE SET value='19'");
      }
      if (ver < 20) {
        // v20: คำนำหน้าชื่อ (นาย / นาง / นางสาว / ดร. …) kept apart from the name.
        await s.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS name_title TEXT');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','20') ON CONFLICT(key) DO UPDATE SET value='20'");
      }
      if (ver < 21) {
        // v21: probation extensions. An extra final round gives the same exam again under a new milestone,
        // so one exam may be given twice to a person (once per milestone); its form number is its own day.
        await s.query(`CREATE TABLE IF NOT EXISTS probation_ext (
          id SERIAL PRIMARY KEY,
          employee_id INT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
          days INT NOT NULL CHECK (days > 0),
          mode TEXT NOT NULL CHECK (mode IN ('shift','round')),
          stage INT,
          note TEXT,
          created_by TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
        await s.query('ALTER TABLE assignments DROP CONSTRAINT IF EXISTS assignments_employee_id_exam_id_key');
        await s.query('CREATE UNIQUE INDEX IF NOT EXISTS assignments_emp_exam_ms ON assignments (employee_id, exam_id, milestone_day)');
        await s.query('ALTER TABLE eval_docs DROP CONSTRAINT IF EXISTS eval_docs_form_check');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','21') ON CONFLICT(key) DO UPDATE SET value='21'");
      }
      if (ver < 22) {
        // a grader's scores wait for HR to confirm before they count
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS hr_pending BOOLEAN NOT NULL DEFAULT false');
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS hr_return_note TEXT');
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS hr_checked_by TEXT');
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS scored_at TIMESTAMPTZ');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','22') ON CONFLICT(key) DO UPDATE SET value='22'");
      }
      if (ver < 23) {
        // papers taken before every answer key was set: key_pending until HR sets them; essays_ok = written part finished
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS key_pending BOOLEAN NOT NULL DEFAULT false');
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS essays_ok BOOLEAN NOT NULL DEFAULT false');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','23') ON CONFLICT(key) DO UPDATE SET value='23'");
      }
      if (ver < 24) {
        // times the employee left the exam page (switched app/tab) and for how long, shown to HR
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS away_count INT NOT NULL DEFAULT 0');
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS away_ms BIGINT NOT NULL DEFAULT 0');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','24') ON CONFLICT(key) DO UPDATE SET value='24'");
      }
      if (ver < 25) {
        // when the employee's result was handled (sent, or skipped); results of papers with no written part go out the next morning
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS result_sent_at TIMESTAMPTZ');
        await s.query("UPDATE assignments SET result_sent_at=COALESCE(graded_at, now()) WHERE status='graded' AND result_sent_at IS NULL");
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','25') ON CONFLICT(key) DO UPDATE SET value='25'");
      }
      if (ver < 26) {
        // false: every employee gets the questions in bank order (1, 2, 3 …) with choices in their original order
        await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS shuffle BOOLEAN NOT NULL DEFAULT true');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','26') ON CONFLICT(key) DO UPDATE SET value='26'");
      }
      if (ver < 27) {
        // a question other questions refer to ("จากข้อ 12"): always shown at its bank number, the rest still shuffle
        await s.query('ALTER TABLE questions ADD COLUMN IF NOT EXISTS pin BOOLEAN NOT NULL DEFAULT false');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','27') ON CONFLICT(key) DO UPDATE SET value='27'");
      }
      if (ver < 28) {
        // HR can keep a question's choices in written order; questions whose choices refer to each other are kept too
        await s.query('ALTER TABLE questions ADD COLUMN IF NOT EXISTS fixed_choices BOOLEAN NOT NULL DEFAULT false');
        // papers already sent but not opened: put such questions' choices back in written order
        const { keepChoiceOrder } = await import('./choiceref');
        const mcs = await s.query("SELECT id, qtype, choices, fixed_choices FROM questions WHERE qtype='mc'");
        const keep = new Set(mcs.filter((x) => keepChoiceOrder(x)).map((x) => x.id));
        if (keep.size) {
          const open = await s.query("SELECT id, layout FROM assignments WHERE status IN ('pending','sent')");
          for (const a of open) {
            let changed = false;
            const lay = a.layout.map((l) => (keep.has(l.q) && Array.isArray(l.p) && l.p.some((v, i) => v !== i) ? ((changed = true), { ...l, p: l.p.map((_, i) => i) }) : l));
            if (changed) await s.query('UPDATE assignments SET layout=$2 WHERE id=$1', [a.id, JSON.stringify(lay)]);
          }
        }
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','28') ON CONFLICT(key) DO UPDATE SET value='28'");
      }
      if (ver < 29) {
        // first-line heads: their own 6-monthly or quarterly exams instead of the staff rounds (no evaluation)
        await s.query("ALTER TABLE exams ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'staff'");
        await s.query('DROP INDEX IF EXISTS exams_dept_milestone');
        await s.query("CREATE UNIQUE INDEX IF NOT EXISTS exams_dept_milestone_aud ON exams ((COALESCE(department, '')), milestone_day, audience)");
        await s.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS is_head BOOLEAN NOT NULL DEFAULT false');
        await s.query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS head_cycle TEXT NOT NULL DEFAULT 'half'");
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','29') ON CONFLICT(key) DO UPDATE SET value='29'");
      }
      if (ver < 30) {
        // links between questions ("จากข้อ 12"): [{ id, n }] = the question pointed at and the number written in the text
        await s.query('ALTER TABLE questions ADD COLUMN IF NOT EXISTS refs JSONB');
        await s.query('ALTER TABLE questions ADD COLUMN IF NOT EXISTS refs_off BOOLEAN NOT NULL DEFAULT false');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','30') ON CONFLICT(key) DO UPDATE SET value='30'");
      }
      if (ver < 31) {
        // retakes: the paper is reopened as attempt N+1; earlier attempts are kept here (scores and answers)
        await s.query('ALTER TABLE assignments ADD COLUMN IF NOT EXISTS attempt INT NOT NULL DEFAULT 1');
        await s.query(`CREATE TABLE IF NOT EXISTS assignment_attempts (
          id SERIAL PRIMARY KEY,
          assignment_id INT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
          attempt INT NOT NULL,
          mc_score NUMERIC, mc_max NUMERIC, essay_score NUMERIC, essay_max NUMERIC,
          total_score NUMERIC, max_score NUMERIC, passed BOOLEAN,
          submitted_at TIMESTAMPTZ, graded_at TIMESTAMPTZ, graded_by TEXT, hr_checked_by TEXT, grader_note TEXT,
          away_count INT, away_ms BIGINT, layout JSONB, answers JSONB,
          retake_by TEXT, retake_note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
        await s.query('CREATE INDEX IF NOT EXISTS assignment_attempts_a ON assignment_attempts (assignment_id, attempt)');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','31') ON CONFLICT(key) DO UPDATE SET value='31'");
      }
      if (ver < 32) {
        // exam window: opens at open_time, closes at close_time on the due date; a quarterly round can end on close_date
        await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS open_time TEXT');
        await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS close_time TEXT');
        await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS close_date DATE');
        await s.query("INSERT INTO settings(key,value) VALUES('schema_v','32') ON CONFLICT(key) DO UPDATE SET value='32'");
      }
    })().catch((e) => { _schema = null; throw e; });
  }
  return _schema;
}

/** Run a parameterised query: q('SELECT ... WHERE id=$1', [id]) */
export async function q(text, params = []) {
  await ensureSchema();
  return sql().query(text, params);
}

export async function one(text, params = []) {
  const rows = await q(text, params);
  return rows[0] || null;
}

/** Settings are read many times per page: one query per key per request. */
const settingRow = cache(async (key) => one('SELECT value FROM settings WHERE key=$1', [key]));
export async function getSetting(key, fallback = null) {
  const r = await settingRow(key);
  return r ? r.value : fallback;
}

export async function setSetting(key, value) {
  await q(
    'INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value',
    [key, String(value)]
  );
}
