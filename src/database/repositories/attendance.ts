import { DAY_MS, dayKey, db, now, startOfDay, uuid } from '@/database/db';
import {
  addDays, canSkip, dowOf, isClassDay, isHoliday, needToAttend, pct, remainingClasses, semesterSkips, standing,
  type Holiday, type Standing,
} from '@/features/attendance/calc';
import { restore, snapshot } from './undo';

export type Kind = 'lecture' | 'lab';
export type Status = 'present' | 'absent' | 'cancelled';
export type Subject = { id: string; name: string; kind: Kind; min_pct: number; initial_attended: number; initial_total: number; archived: number };
export type Slot = { id: string; subject_id: string; dow: number; start: string; end_time: string };
export type Semester = { start_day: string | null; end_day: string | null; remind_on: number; remind_at: string };
export type HolidayRow = Holiday & { id: string; label: string };

// ---------- subjects ----------
export const listSubjects = () =>
  db.getAllAsync<Subject>('SELECT * FROM att_subjects WHERE archived = 0 ORDER BY kind, name COLLATE NOCASE');
export const getSubject = (id: string) => db.getFirstAsync<Subject>('SELECT * FROM att_subjects WHERE id = ?', id);

export async function saveSubject(s: Partial<Subject> & { name: string }) {
  const t = now();
  const id = s.id ?? uuid();
  await db.runAsync(
    `INSERT INTO att_subjects (id, name, kind, min_pct, initial_attended, initial_total, archived, created_at, updated_at)
     VALUES (?,?,?,?,?,?,0,?,?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind, min_pct = excluded.min_pct,
       initial_attended = excluded.initial_attended, initial_total = excluded.initial_total, updated_at = excluded.updated_at`,
    id, s.name.trim(), s.kind ?? 'lecture', s.min_pct ?? 75, s.initial_attended ?? 0, s.initial_total ?? 0, t, t,
  );
  return id;
}
/** Deletes the subject with (cascade) its slots and records; resolves to its undo. */
export async function deleteSubject(id: string) {
  const [s, slots, recs] = await Promise.all([
    snapshot('att_subjects', 'id = ?', id), snapshot('att_slots', 'subject_id = ?', id), snapshot('att_records', 'subject_id = ?', id),
  ]);
  await db.runAsync('DELETE FROM att_subjects WHERE id = ?', id);
  return async () => { await restore('att_subjects', s); await restore('att_slots', slots); await restore('att_records', recs); };
}

// ---------- timetable ----------
export type SlotRow = Slot & { name: string; kind: Kind };
export const listSlots = () =>
  db.getAllAsync<SlotRow>(
    `SELECT s.*, j.name, j.kind FROM att_slots s JOIN att_subjects j ON j.id = s.subject_id
     WHERE j.archived = 0 ORDER BY s.dow, s.start`,
  );
export async function saveSlot(s: Omit<Slot, 'id'> & { id?: string }) {
  const t = now();
  const id = s.id ?? uuid();
  await db.runAsync(
    `INSERT INTO att_slots (id, subject_id, dow, start, end_time, created_at, updated_at) VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET subject_id = excluded.subject_id, dow = excluded.dow, start = excluded.start,
       end_time = excluded.end_time, updated_at = excluded.updated_at`,
    id, s.subject_id, s.dow, s.start, s.end_time, t, t,
  );
  return id;
}
/** Past records keep their history (slot_id SET NULL); the undo re-links them. */
export async function deleteSlot(id: string) {
  const [slot, recs] = await Promise.all([snapshot('att_slots', 'id = ?', id), db.getAllAsync<{ id: string }>('SELECT id FROM att_records WHERE slot_id = ?', id)]);
  await db.runAsync('DELETE FROM att_slots WHERE id = ?', id);
  return async () => {
    await restore('att_slots', slot);
    for (const r of recs) await db.runAsync('UPDATE att_records SET slot_id = ?, updated_at = ? WHERE id = ?', id, now(), r.id);
  };
}

// ---------- semester + holidays ----------
const DEFAULT_SEMESTER: Semester = { start_day: null, end_day: null, remind_on: 1, remind_at: '17:30' };
export async function getSemester(): Promise<Semester> {
  return (await db.getFirstAsync<Semester>("SELECT start_day, end_day, remind_on, remind_at FROM att_semester WHERE id = 'current'")) ?? DEFAULT_SEMESTER;
}
export async function saveSemester(p: Partial<Semester>) {
  const s = { ...(await getSemester()), ...p };
  await db.runAsync(
    `INSERT INTO att_semester (id, start_day, end_day, remind_on, remind_at, updated_at) VALUES ('current',?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET start_day = excluded.start_day, end_day = excluded.end_day,
       remind_on = excluded.remind_on, remind_at = excluded.remind_at, updated_at = excluded.updated_at`,
    s.start_day, s.end_day, s.remind_on, s.remind_at, now(),
  );
}
export const listHolidays = () => db.getAllAsync<HolidayRow>('SELECT id, from_day, to_day, label FROM att_holidays ORDER BY from_day');
export async function addHoliday(from: string, to: string, label: string) {
  const t = now();
  await db.runAsync('INSERT INTO att_holidays (id, from_day, to_day, label, created_at, updated_at) VALUES (?,?,?,?,?,?)',
    uuid(), from, to < from ? from : to, label.trim(), t, t);
}
/** Resolves to its undo. */
export async function deleteHoliday(id: string) {
  const rows = await snapshot('att_holidays', 'id = ?', id);
  await db.runAsync('DELETE FROM att_holidays WHERE id = ?', id);
  return () => restore('att_holidays', rows);
}

// ---------- marking ----------
/** Mark a timetable class (one record per slot per day; marking again changes it). */
export async function markSlot(subjectId: string, slotId: string, day: string, start: string, status: Status) {
  const t = now();
  const cur = await db.getFirstAsync<{ id: string }>('SELECT id FROM att_records WHERE slot_id = ? AND day = ?', slotId, day);
  if (cur) await db.runAsync('UPDATE att_records SET status = ?, updated_at = ? WHERE id = ?', status, t, cur.id);
  else {
    await db.runAsync(
      'INSERT INTO att_records (id, subject_id, slot_id, day, start, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
      uuid(), subjectId, slotId, day, start, status, t, t,
    );
  }
}
/** An extra / makeup class that isn't in the timetable. */
export async function addExtra(subjectId: string, day: string, status: Status, start: string | null = null) {
  const t = now();
  await db.runAsync(
    'INSERT INTO att_records (id, subject_id, slot_id, day, start, status, created_at, updated_at) VALUES (?,?,NULL,?,?,?,?,?)',
    uuid(), subjectId, day, start, status, t, t,
  );
}
export const setRecordStatus = (id: string, status: Status) =>
  db.runAsync('UPDATE att_records SET status = ?, updated_at = ? WHERE id = ?', status, now(), id);
/** Resolves to its undo. */
export async function deleteRecord(id: string) {
  const rows = await snapshot('att_records', 'id = ?', id);
  await db.runAsync('DELETE FROM att_records WHERE id = ?', id);
  return () => restore('att_records', rows);
}

// ---------- views ----------
export type DayClass = {
  key: string; subject_id: string; name: string; kind: Kind; slot_id: string | null; record_id: string | null;
  start: string | null; end_time: string | null; status: Status | null; extra: boolean;
};

/** A day's classes: timetable slots (unless holiday / outside the semester) plus any extra classes, by time. */
export async function dayClasses(day: string) {
  const [slots, holidays, sem, records] = await Promise.all([
    listSlots(), listHolidays(), getSemester(),
    db.getAllAsync<{ id: string; subject_id: string; slot_id: string | null; start: string | null; status: Status; name: string; kind: Kind }>(
      `SELECT r.id, r.subject_id, r.slot_id, r.start, r.status, j.name, j.kind FROM att_records r
       JOIN att_subjects j ON j.id = r.subject_id WHERE r.day = ?`, day),
  ]);
  const dow = dowOf(day);
  const holiday = isHoliday(day, holidays);
  const inSemester = !((sem.start_day && day < sem.start_day) || (sem.end_day && day > sem.end_day));
  const classes: DayClass[] = [];
  if (!holiday && inSemester) {
    for (const s of slots.filter((x) => x.dow === dow)) {
      const r = records.find((x) => x.slot_id === s.id);
      classes.push({ key: s.id, subject_id: s.subject_id, name: s.name, kind: s.kind, slot_id: s.id, record_id: r?.id ?? null, start: s.start, end_time: s.end_time, status: r?.status ?? null, extra: false });
    }
  }
  for (const r of records.filter((x) => x.slot_id == null)) {
    classes.push({ key: r.id, subject_id: r.subject_id, name: r.name, kind: r.kind, slot_id: null, record_id: r.id, start: r.start, end_time: null, status: r.status, extra: true });
  }
  classes.sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99'));
  return { classes, holiday: holiday ? holidays.find((h) => day >= h.from_day && day <= h.to_day)?.label || 'Holiday' : null, inSemester };
}

export type SubjectStat = Subject & {
  attended: number; total: number; absent: number; cancelled: number; pct: number | null; standing: Standing;
  skip: number; need: number; remaining: number | null; semSkip: number | null;
};

/** Every subject's numbers: %, standing vs its minimum, can-skip / need-to-attend, and semester projection. */
export async function subjectStats() {
  const today = dayKey();
  const [subjects, slots, holidays, sem, counts, todayMarked] = await Promise.all([
    listSubjects(), listSlots(), listHolidays(), getSemester(),
    db.getAllAsync<{ subject_id: string; p: number; a: number; c: number }>(
      `SELECT subject_id, SUM(status = 'present') AS p, SUM(status = 'absent') AS a, SUM(status = 'cancelled') AS c
       FROM att_records GROUP BY subject_id`),
    db.getAllAsync<{ subject_id: string; n: number }>(
      'SELECT subject_id, COUNT(*) AS n FROM att_records WHERE day = ? AND slot_id IS NOT NULL GROUP BY subject_id', today),
  ]);
  const from = sem.start_day && sem.start_day > today ? sem.start_day : today;
  const stats: SubjectStat[] = subjects.map((s) => {
    const c = counts.find((x) => x.subject_id === s.id);
    const attended = s.initial_attended + (c?.p ?? 0);
    const absent = c?.a ?? 0;
    const total = s.initial_total + (c?.p ?? 0) + absent;
    const dows = slots.filter((x) => x.subject_id === s.id).map((x) => x.dow);
    const remaining = sem.end_day
      ? Math.max(0, remainingClasses(dows, from, sem.end_day, holidays) - (from === today ? todayMarked.find((x) => x.subject_id === s.id)?.n ?? 0 : 0))
      : null;
    return {
      ...s, attended, total, absent, cancelled: c?.c ?? 0, pct: pct(attended, total), standing: standing(attended, total, s.min_pct),
      skip: canSkip(attended, total, s.min_pct), need: needToAttend(attended, total, s.min_pct),
      remaining, semSkip: remaining == null ? null : semesterSkips(attended, total, remaining, s.min_pct),
    };
  });
  const a = stats.reduce((n, s) => n + s.attended, 0), t = stats.reduce((n, s) => n + s.total, 0);
  const rank = { risk: 0, edge: 1, safe: 2, none: 3 } as const;
  const lowest = [...stats].filter((s) => s.pct != null).sort((x, y) => rank[x.standing] - rank[y.standing] || (x.pct! - x.min_pct) - (y.pct! - y.min_pct))[0] ?? null;
  return { stats, overall: pct(a, t), lowest, atRisk: stats.filter((s) => s.standing === 'risk' || s.standing === 'edge') };
}

export const subjectHistory = (subjectId: string) =>
  db.getAllAsync<{ id: string; day: string; start: string | null; status: Status; slot_id: string | null }>(
    'SELECT id, day, start, status, slot_id FROM att_records WHERE subject_id = ? ORDER BY day DESC, start DESC', subjectId);

// ---------- reminders (wired into src/services/notifications.ts rescheduleNotifications) ----------
const at = (dayStart: number, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(dayStart);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
};

/** "Mark today's classes" on class days for the next `days` days, naming subjects at risk. Skips today if all marked. */
export async function attendanceReminders(days = 3): Promise<{ when: number; title: string; body: string; url: string }[]> {
  const sem = await getSemester();
  if (!sem.remind_on) return [];
  const [slots, holidays, { atRisk }, todayView] = await Promise.all([listSlots(), listHolidays(), subjectStats(), dayClasses(dayKey())]);
  const dows = slots.map((s) => s.dow);
  const risk = atRisk.filter((s) => s.standing === 'risk').map((s) => `${s.name} ${Math.round(s.pct ?? 0)}%`);
  const out: { when: number; title: string; body: string; url: string }[] = [];
  for (let i = 0; i < days; i++) {
    const ds = startOfDay() + i * DAY_MS;
    const day = dayKey(ds);
    if (!isClassDay(day, dows, holidays, sem)) continue;
    if (i === 0 && todayView.classes.length && todayView.classes.every((c) => c.status)) continue;
    out.push({
      when: at(ds, sem.remind_at), title: 'Attendance', url: '/(tabs)/attendance',
      body: risk.length ? `Mark today's classes. Below minimum: ${risk.join(', ')}` : "Mark today's classes (one tap each).",
    });
  }
  return out;
}

/** Everything the "Can I skip a day?" planner needs for the next `days` days, in one go (the screen computes per day). */
export async function skipPlanData(days = 21) {
  const today = dayKey();
  const [{ stats }, slots, holidays, sem, records] = await Promise.all([
    subjectStats(), listSlots(), listHolidays(), getSemester(),
    db.getAllAsync<{ subject_id: string; slot_id: string | null; day: string; start: string | null; status: Status; name: string }>(
      `SELECT r.subject_id, r.slot_id, r.day, r.start, r.status, j.name FROM att_records r
       JOIN att_subjects j ON j.id = r.subject_id WHERE r.day >= ? AND r.day <= ? AND j.archived = 0`,
      today, addDays(today, days)),
  ]);
  return { today, stats, slots, holidays, sem, records };
}
