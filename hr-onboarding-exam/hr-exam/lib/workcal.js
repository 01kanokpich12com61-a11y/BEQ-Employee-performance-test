
/**
 * Probation calendar. 'month' (30/60/90 days): whole months stepping back one day, see reportDate.
 * Probation calendar. Default ('calendar'): every day counts, weekends and holidays included;
 * the first day at work is day 1, so the 7-day exam is sent on day 6 and done that day.
 * Optional per exam ('work'): count working days only, using the rules below.
 * - A working day is Monday–Friday that is not in the `holidays` table.
 * - The first day at work counts as day 1.
 * - Exams with count_mode 'work' land on the Nth working day (7th working day, 14th, ...).
 * - Exams with count_mode 'calendar' (the 119-day probation) land on the Nth calendar day; if that
 *   day is not a working day the report moves back to the last working day before it, so the
 *   result is in before the probation ends.
 * - The exam is sent `send_before_days` working days before the report day and is due
 *   `due_before_days` working days before it (both 1 = sent on working day 6, done that day,
 *   HR reports on working day 7).
 */

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Same day n months later (end of month clamps: 31 Jan + 1 month = 28/29 Feb). */
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}

/** 30 → 1 month, 60 → 2, 90 → 3 (used by count_mode 'month'). */
export const monthsOf = (days) => Math.max(1, Math.round(Number(days) / 30));

export function daysBetween(a, b) {
  return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
}

function dow(iso) {
  return new Date(iso + 'T00:00:00Z').getUTCDay();
}

export class WorkCalendar {
  constructor(holidays = []) {
    this.holidays = new Set(holidays);
  }

  isWork(iso) {
    const w = dow(iso);
    return w !== 0 && w !== 6 && !this.holidays.has(iso);
  }

  /** The nth working day counting `start` as the first (if it is a working day). */
  nthWork(start, n) {
    let d = start;
    let c = 0;
    for (let i = 0; i < 3000; i++) {
      if (this.isWork(d) && ++c === n) return d;
      d = addDays(d, 1);
    }
    return d;
  }

  /** k working days before `iso` (k = 0 returns iso itself). */
  prevWork(iso, k) {
    let d = iso;
    for (let i = 0; i < k; i++) {
      let guard = 0;
      do { d = addDays(d, -1); } while (!this.isWork(d) && ++guard < 60);
    }
    return d;
  }

  /** The first working day on or after `iso`. */
  nextWorkFrom(iso) {
    let d = iso;
    for (let i = 0; i < 60 && !this.isWork(d); i++) d = addDays(d, 1);
    return d;
  }

  /** Report (milestone) day for one exam. */
  reportDate(start, exam) {
    // Quarterly rounds happen on the date HR set for the whole department (none yet = not scheduled).
    if (Number(exam.milestone_day) >= 100000) return exam.exam_on ? addDays(exam.exam_on, 1) : null; // sent and done on the exam date, reported the day after
    // Rounds for permanent staff (every 6 months from 1 year) fall on the same date n months after the start date.
    if (Number(exam.milestone_day) >= 360) return addMonths(start, Math.round((Number(exam.milestone_day) * 12) / 365));
    const m = Number(exam.milestone_day);
    if (exam.count_mode === 'work') return this.nthWork(start, m);
    // Whole months, stepping back one day (start 26 Oct, 1 month → 25 Nov); a weekend or holiday moves it earlier.
    if (exam.count_mode === 'month') {
      const d = addDays(addMonths(start, monthsOf(m)), -1);
      return this.isWork(d) ? d : this.prevWork(d, 1);
    }
    return addDays(start, m - 1);
  }

  /** { send, due, report } as YYYY-MM-DD. */
  plan(start, exam) {
    const report = this.reportDate(start, exam);
    if (!report) return null;
    const sb = Math.max(0, Number(exam.send_before_days ?? 1));
    const db = Math.max(0, Number(exam.due_before_days ?? 1));
    if (exam.count_mode === 'month') {
      // report = appraisal appointment; grade = the working day before it (written answers graded, employee told).
      return { report, send: this.prevWork(report, sb), due: this.prevWork(report, db), grade: this.prevWork(report, 1), appt: report };
    }
    if (exam.count_mode !== 'work') return { report, send: addDays(report, -sb), due: addDays(report, -db) };
    return { report, send: this.prevWork(report, sb), due: this.prevWork(report, db) };
  }

  /** Working-day number of `today` since `start` (start = 1). 0 before the first working day. */
  workdayNo(start, today) {
    if (today < start) return 0;
    let c = 0;
    for (let d = start; d <= today; d = addDays(d, 1)) if (this.isWork(d)) c++;
    return c;
  }
}

