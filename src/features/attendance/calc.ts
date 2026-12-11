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
