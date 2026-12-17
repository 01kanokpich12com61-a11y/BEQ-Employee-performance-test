import { neon } from '@neondatabase/serverless';

let _sql;
export function sql() {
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
function ensureSchema() {
  if (!_schema) {
    _schema = (async () => {
      const s = sql();
      const v = await s.query("SELECT value FROM settings WHERE key='schema_v'").catch(() => []);
      const ver = Number(v[0]?.value || 0);
      if (ver >= 4) return;
      if (ver === 3) {
        // v4: the trial-data feature was removed; clear anything it created (DEMO employees, [ตัวอย่าง] questions).
        await s.query("DELETE FROM assignments WHERE employee_id IN (SELECT id FROM employees WHERE emp_code IN ('DEMO01','DEMO02'))");
        await s.query("DELETE FROM employees WHERE emp_code IN ('DEMO01','DEMO02')");
        await s.query("UPDATE questions SET active=false WHERE body LIKE '[ตัวอย่าง] %' AND id IN (SELECT question_id FROM answers)");
        await s.query("DELETE FROM questions WHERE body LIKE '[ตัวอย่าง] %' AND id NOT IN (SELECT question_id FROM answers)");
        await s.query("UPDATE settings SET value='4' WHERE key='schema_v'");
        return;
      }
      await s.query('CREATE TABLE IF NOT EXISTS holidays (d DATE PRIMARY KEY, name TEXT NOT NULL)');
      const added = await s.query(
        "SELECT 1 FROM information_schema.columns WHERE table_name='exams' AND column_name='count_mode'"
      );
      if (!added.length) {
        await s.query("ALTER TABLE exams ADD COLUMN count_mode TEXT NOT NULL DEFAULT 'calendar'");
      }
      await s.query('ALTER TABLE exams ADD COLUMN IF NOT EXISTS auto_send BOOLEAN NOT NULL DEFAULT true');
      // Day-1 exam: done on the first day at work; HR sends it by hand at orientation.
      await s.query(
        `INSERT INTO exams (milestone_day, title, description, mc_count, essay_count, pass_percent, due_days, send_before_days, due_before_days, count_mode, auto_send)
         VALUES (1, 'แบบทดสอบวันแรก: ปฐมนิเทศ', 'ทดสอบความเข้าใจหลังปฐมนิเทศวันแรก', 10, 1, 70, 0, 0, 0, 'calendar', false)
         ON CONFLICT (milestone_day) DO NOTHING`
      );
      const n = await s.query('SELECT count(*)::int n FROM holidays');
      if (!n[0].n) {
        await s.query(
          'INSERT INTO holidays (d, name) SELECT * FROM unnest($1::date[], $2::text[]) ON CONFLICT DO NOTHING',
          [HOLIDAYS.map((h) => h[0]), HOLIDAYS.map((h) => h[1])]
        );
      }
      await s.query("INSERT INTO settings(key,value) VALUES('schema_v','4') ON CONFLICT(key) DO UPDATE SET value='4'");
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

export async function getSetting(key, fallback = null) {
  const r = await one('SELECT value FROM settings WHERE key=$1', [key]);
  return r ? r.value : fallback;
}

export async function setSetting(key, value) {
  await q(
    'INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value',
    [key, String(value)]
  );
}
