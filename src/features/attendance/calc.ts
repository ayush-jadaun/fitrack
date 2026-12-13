// Attendance maths. Pure (node tests). Days are local 'YYYY-MM-DD' strings, dow 0 = Sunday.

export type Holiday = { from_day: string; to_day: string };
export type Standing = 'none' | 'risk' | 'edge' | 'safe';

export const pct = (attended: number, total: number) => (total > 0 ? (attended / total) * 100 : null);

/** Classes you can miss from now on and still be at or above `min` %. */
export const canSkip = (attended: number, total: number, min: number) =>
  min <= 0 ? Infinity : Math.max(0, Math.floor((attended * 100) / min - total + 1e-9));

/** Classes in a row you must attend to get back to `min` %. */
export function needToAttend(attended: number, total: number, min: number) {
  if (min >= 100) return attended === total ? 0 : Infinity;
  return Math.max(0, Math.ceil((min * total - 100 * attended) / (100 - min) - 1e-9));
}

/** risk: below the minimum · edge: at/above it but one more absence drops you below · safe: room to skip. */
export function standing(attended: number, total: number, min: number): Standing {
  if (total === 0) return 'none';
  if ((attended / total) * 100 < min - 1e-9) return 'risk';
  return canSkip(attended, total, min) === 0 ? 'edge' : 'safe';
}

const parse = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const fmt = (d: Date) => `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;
export const addDays = (day: string, n: number) => {
  const d = parse(day);
  d.setDate(d.getDate() + n);
  return fmt(d);
};
export const dowOf = (day: string) => parse(day).getDay();
export const isHoliday = (day: string, holidays: Holiday[]) => holidays.some((h) => day >= h.from_day && day <= h.to_day);

/** Scheduled classes from `from` to `to` (inclusive), skipping holidays. `slotDows` has one entry per weekly slot. */
export function remainingClasses(slotDows: number[], from: string, to: string, holidays: Holiday[]) {
  if (!slotDows.length || from > to) return 0;
  let n = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (isHoliday(day, holidays)) continue;
    const dow = dowOf(day);
    for (const s of slotDows) if (s === dow) n++;
  }
  return n;
}

/** Of the `remaining` classes this semester, how many you can skip and still finish at or above `min`. */
export function semesterSkips(attended: number, total: number, remaining: number, min: number) {
  const k = Math.floor(attended + remaining - (min / 100) * (total + remaining) + 1e-9);
  return Math.min(remaining, Math.max(0, k));
}

/** "Can skip 3 · 5 left this sem" / "Attend the next 4" / "No skips left". */
export function skipLine(s: { pct: number | null; standing: Standing; skip: number; need: number; semSkip: number | null }) {
  if (s.pct == null) return 'No classes yet';
  if (s.standing === 'risk') return `Attend the next ${s.need}`;
  const sem = s.semSkip != null ? ` · ${s.semSkip} left this sem` : '';
  return s.skip === 0 ? `No skips left${sem}` : `Can skip ${s.skip}${sem}`;
}

/** Is `day` a class day: inside the semester (when set), not a holiday, and has slots that weekday. */
export function isClassDay(day: string, slotDows: number[], holidays: Holiday[], semester?: { start_day: string | null; end_day: string | null }) {
  if (semester?.start_day && day < semester.start_day) return false;
  if (semester?.end_day && day > semester.end_day) return false;
  return !isHoliday(day, holidays) && slotDows.includes(dowOf(day));
}

/** Timetable classes per subject from `from` up to (not including) `before`, inside the semester and not on holidays. */
export function classesBetween(
  slots: { subject_id: string; dow: number }[], from: string, before: string, holidays: Holiday[],
  semester?: { start_day: string | null; end_day: string | null },
) {
  const out = new Map<string, number>();
  for (let day = from; day < before; day = addDays(day, 1)) {
    if (!isClassDay(day, slots.map((s) => s.dow), holidays, semester)) continue;
    const dow = dowOf(day);
    for (const s of slots) if (s.dow === dow) out.set(s.subject_id, (out.get(s.subject_id) ?? 0) + 1);
  }
  return out;
}

export type SkipSubject = { id: string; name: string; min_pct: number; attended: number; total: number; upcoming: number; onDay: number };
export type SkipRow = SkipSubject & { before: number; after: number; ok: boolean };

/**
 * Skipping a whole day: assumes you attend every class between now and that day (`upcoming`), then miss
 * that day's `onDay` classes. ok = the subject is still at or above its own minimum afterwards.
 */
export function skipDay(subjects: SkipSubject[]) {
  const rows: SkipRow[] = subjects.filter((s) => s.onDay > 0).map((s) => {
    const a = s.attended + s.upcoming, t = s.total + s.upcoming;
    const before = t > 0 ? (a / t) * 100 : 100;
    const after = (a / (t + s.onDay)) * 100;
    return { ...s, before, after, ok: after >= s.min_pct - 1e-9 };
  });
  return { rows, safe: rows.every((r) => r.ok), below: rows.filter((r) => !r.ok) };
}

/** "No classes on Friday" / "Safe to skip Friday" / "Skipping Friday drops DBMS Lab below 75%". */
export function skipVerdict(label: string, r: ReturnType<typeof skipDay>) {
  if (!r.rows.length) return `No classes on ${label}`;
  if (r.safe) return `Safe to skip ${label}`;
  const drops = r.below.filter((x) => x.before >= x.min_pct - 1e-9), keeps = r.below.filter((x) => x.before < x.min_pct - 1e-9);
  const names = (xs: SkipRow[]) => xs.map((x) => `${x.name} below ${x.min_pct}%`).join(', ');
  return [drops.length && `drops ${names(drops)}`, keeps.length && `keeps ${names(keeps)}`]
    .filter(Boolean).join(' and ').replace(/^/, `Skipping ${label} `);
}

type PlanSlot = { id: string; subject_id: string; dow: number; start: string; end_time: string };
type PlanRecord = { subject_id: string; slot_id: string | null; day: string; status: 'present' | 'absent' | 'cancelled' };

/** The planner for one day: that day's timetable classes (with any marks) and the skipDay maths per subject. */
export function planSkipDay(day: string, today: string, d: {
  stats: { id: string; name: string; min_pct: number; attended: number; total: number }[];
  slots: PlanSlot[]; holidays: Holiday[]; sem: { start_day: string | null; end_day: string | null }; records: PlanRecord[];
}) {
  const off = isHoliday(day, d.holidays) ? 'holiday' as const
    : (d.sem.start_day && day < d.sem.start_day) || (d.sem.end_day && day > d.sem.end_day) ? 'outside' as const : null;
  const dow = dowOf(day);
  const classes = off ? [] : d.slots.filter((s) => s.dow === dow)
    .map((s) => ({ ...s, status: d.records.find((r) => r.slot_id === s.id && r.day === day)?.status ?? null }))
    .sort((a, b) => a.start.localeCompare(b.start));
  const upcoming = classesBetween(d.slots, today, day, d.holidays, d.sem);
  for (const r of d.records) {
    if (r.slot_id && r.day >= today && r.day < day && upcoming.has(r.subject_id)) upcoming.set(r.subject_id, upcoming.get(r.subject_id)! - 1);
  }
  const onDay = new Map<string, number>();
  for (const c of classes) if (!c.status) onDay.set(c.subject_id, (onDay.get(c.subject_id) ?? 0) + 1);
  const plan = skipDay(d.stats.map((s) => ({
    id: s.id, name: s.name, min_pct: s.min_pct, attended: s.attended, total: s.total,
    upcoming: Math.max(0, upcoming.get(s.id) ?? 0), onDay: onDay.get(s.id) ?? 0,
  })));
  return { off, classes, ...plan };
}
