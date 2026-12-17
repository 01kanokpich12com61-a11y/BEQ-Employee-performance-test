-- ระบบแบบทดสอบพนักงาน: สร้างฐานข้อมูลครั้งแรก (แบบคำสั่งเดียว ใช้กับหน้า Query ของ Vercel ได้)
-- วิธีใช้: เอาติ๊ก Read-only ออก → วางทั้งไฟล์ → กด Run
-- เช็กผล: รัน  SELECT count(*) FROM exams;  ต้องได้ 6
DO $setup$
BEGIN
CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  emp_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  department TEXT,
  position TEXT,
  phone TEXT,
  email TEXT,
  start_date DATE NOT NULL,
  line_user_id TEXT UNIQUE,
  line_display_name TEXT,
  link_code TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exams (
  id SERIAL PRIMARY KEY,
  milestone_day INTEGER NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT,
  mc_count INTEGER NOT NULL DEFAULT 10,
  essay_count INTEGER NOT NULL DEFAULT 2,
  pass_percent INTEGER NOT NULL DEFAULT 70,
  time_limit_min INTEGER,
  due_days INTEGER NOT NULL DEFAULT 7,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  send_before_days INTEGER NOT NULL DEFAULT 1,
  due_before_days INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS questions (
  id SERIAL PRIMARY KEY,
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  qtype TEXT NOT NULL CHECK (qtype IN ('mc','essay')),
  body TEXT NOT NULL,
  choices JSONB,
  correct_index INTEGER,
  points NUMERIC NOT NULL DEFAULT 1,
  guideline TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS questions_exam_idx ON questions (exam_id, qtype) WHERE active;

CREATE TABLE IF NOT EXISTS assignments (
  id SERIAL PRIMARY KEY,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  milestone_day INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  layout JSONB NOT NULL,
  set_signature TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','sent','in_progress','submitted','graded','expired')),
  due_date DATE,
  sent_at TIMESTAMPTZ,
  reminder_sent_at TIMESTAMPTZ,
  notify_error TEXT,
  started_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  graded_at TIMESTAMPTZ,
  graded_by TEXT,
  mc_score NUMERIC,
  mc_max NUMERIC,
  essay_score NUMERIC,
  essay_max NUMERIC,
  total_score NUMERIC,
  max_score NUMERIC,
  passed BOOLEAN,
  grader_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, exam_id)
);
CREATE INDEX IF NOT EXISTS assignments_status_idx ON assignments (status);

CREATE TABLE IF NOT EXISTS answers (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  choice_index INTEGER,
  essay_text TEXT,
  is_correct BOOLEAN,
  score NUMERIC,
  max_points NUMERIC NOT NULL,
  grader_comment TEXT,
  UNIQUE (assignment_id, question_id)
);

CREATE TABLE IF NOT EXISTS notification_log (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER REFERENCES assignments(id) ON DELETE SET NULL,
  employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  ok BOOLEAN NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hr_recipients (
  id SERIAL PRIMARY KEY,
  line_user_id TEXT NOT NULL UNIQUE,
  display_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  role TEXT NOT NULL DEFAULT 'hr'
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exec_reports (
  id SERIAL PRIMARY KEY,
  report_date DATE NOT NULL,
  milestone_day INTEGER NOT NULL,
  sent_at TIMESTAMPTZ,
  recipients INTEGER NOT NULL DEFAULT 0,
  detail TEXT,
  UNIQUE (report_date, milestone_day)
);

-- ชุดแบบทดสอบ 6 ด่าน (ส่งก่อนครบ 1 วัน, ให้ทำภายในวันนั้น)
INSERT INTO exams (milestone_day, title, description, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days) VALUES
  (7,   'แบบทดสอบ 7 วัน: ความรู้พื้นฐานองค์กร',         'ทดสอบความเข้าใจเรื่ององค์กร กฎระเบียบ และสวัสดิการ', 10, 1, 70, 5, 1, 1),
  (14,  'แบบทดสอบ 14 วัน: ความปลอดภัยและระเบียบการทำงาน', 'ทดสอบความรู้ด้านความปลอดภัยและขั้นตอนการทำงาน',     10, 1, 70, 5, 1, 1),
  (30,  'แบบทดสอบ 30 วัน: ความรู้ในงาน',                'ทดสอบความรู้เฉพาะงานที่ได้รับมอบหมาย',              15, 2, 70, 7, 1, 1),
  (60,  'แบบทดสอบ 60 วัน: ทักษะการทำงาน',               'ทดสอบทักษะและการแก้ปัญหาในงาน',                     15, 2, 70, 7, 1, 1),
  (90,  'แบบทดสอบ 90 วัน: การประยุกต์ใช้',               'ทดสอบการนำความรู้ไปใช้จริง',                         20, 2, 70, 7, 1, 1),
  (119, 'แบบทดสอบ 119 วัน: ประเมินก่อนผ่านทดลองงาน',     'ประเมินภาพรวมก่อนครบกำหนดทดลองงาน',                  20, 3, 70, 1, 1, 1)
ON CONFLICT (milestone_day) DO NOTHING;

INSERT INTO settings (key, value) VALUES ('grace_days', '0')
ON CONFLICT (key) DO NOTHING;
END
$setup$;
