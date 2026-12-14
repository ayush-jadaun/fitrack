import { line } from '../../services/copy.ts';
// Habit streaks and rates. Pure functions on 'YYYY-MM-DD' strings (calendar days, no time zones), node-testable.

export type HabitKind = 'yesno' | 'count' | 'quit' | 'weekly';
export type HabitDef = { kind: HabitKind; target: number; days: string; start_day: string };
/** day → value (done flag, count, or slips for quit habits; FROZEN = a missed day covered by the weekly freeze). */
export type LogMap = Map<string, number>;
/** Log value for a frozen day: not done, but the streak carries over it (one per Mon–Sun week, daily/counted habits). */
export const FROZEN = -1;

const DAY = 86_400_000;
const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fromMs(toMs(d) + n * DAY);
export const dow = (d: string) => new Date(toMs(d)).getUTCDay(); // 0 = Sunday
/** Monday of the week containing d (the app's weeks start on Monday). */
export const weekOf = (d: string) => addDays(d, -((dow(d) + 6) % 7));
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);

/** Scheduled that day? quit and weekly habits run every day. */
export const isDue = (h: HabitDef, day: string) =>
  day >= h.start_day && (h.kind === 'quit' || h.kind === 'weekly' || h.days.includes(String(dow(day))));

/** Did the day count as a success? (quit: no slips; weekly: any check-in) */
export function isDone(h: HabitDef, value: number | undefined) {
  const v = value ?? 0;
  if (h.kind === 'quit') return v === 0;
  if (h.kind === 'count') return v >= h.target;
  return v >= 1;
}

/** Check-ins in the Mon–Sun week containing `day`, up to `day`. */
export function weekCount(logs: LogMap, day: string) {
  let n = 0;
  for (let d = weekOf(day); d <= day; d = addDays(d, 1)) if ((logs.get(d) ?? 0) >= 1) n++;
  return n;
}

/**
 * Current streak, in days (weeks for weekly habits). Today not being done yet doesn't break it:
 * the streak then counts up to yesterday. Unscheduled days are skipped, not broken.
 */
export function currentStreak(h: HabitDef, logs: LogMap, today: string) {
  if (today < h.start_day) return 0;
  if (h.kind === 'quit') {
    if ((logs.get(today) ?? 0) > 0) return 0;
    let d = today;
    while (d >= h.start_day && (logs.get(d) ?? 0) === 0) d = addDays(d, -1);
    return daysBetween(d, today);
  }
  if (h.kind === 'weekly') {
    let w = weekOf(today);
    let n = 0;
    if (weekCount(logs, today) >= h.target) n++;
    w = addDays(w, -7);
    while (addDays(w, 6) >= h.start_day && weekCount(logs, addDays(w, 6)) >= h.target) { n++; w = addDays(w, -7); }
    return n;
  }
  let d = isDone(h, logs.get(today)) ? today : addDays(today, -1);
  let n = 0;
  while (d >= h.start_day) {
    if (isDue(h, d) && logs.get(d) !== FROZEN) {
      if (!isDone(h, logs.get(d))) break;
      n++;
    }
    d = addDays(d, -1);
  }
  return n;
}

/** Longest streak ever, same units as currentStreak. */
export function bestStreak(h: HabitDef, logs: LogMap, today: string) {
  if (today < h.start_day) return 0;
  let best = 0;
  let run = 0;
  if (h.kind === 'weekly') {
    for (let w = weekOf(h.start_day); w <= today; w = addDays(w, 7)) {
      const end = addDays(w, 6) < today ? addDays(w, 6) : today;
      if (weekCount(logs, end) >= h.target) best = Math.max(best, ++run);
      else if (end < today) run = 0; // the current week can still be met
    }
    return best;
  }
  for (let d = h.start_day; d <= today; d = addDays(d, 1)) {
    if (!isDue(h, d) || (h.kind !== 'quit' && logs.get(d) === FROZEN)) continue;
    if (isDone(h, logs.get(d))) best = Math.max(best, ++run);
    else if (d < today || h.kind === 'quit') run = 0; // an unfinished today doesn't reset a tick habit
  }
  return best;
}

/** Share of the last `window` days (weeks for weekly) that succeeded, counting only days since start. 0..1 */
export function completionRate(h: HabitDef, logs: LogMap, today: string, window = 30) {
  if (h.kind === 'weekly') {
    let met = 0, total = 0;
    for (let i = 1; i <= Math.ceil(window / 7); i++) {
      const end = addDays(weekOf(today), -7 * i + 6);
      if (end < h.start_day) break;
      total++;
      if (weekCount(logs, end) >= h.target) met++;
    }
    return total ? met / total : 0;
  }
  let met = 0, total = 0;
  for (let i = 0; i < window; i++) {
    const d = addDays(today, -i);
    if (d < h.start_day) break;
    if (!isDue(h, d) || logs.get(d) === FROZEN) continue;
    if (d === today && !isDone(h, logs.get(d)) && h.kind !== 'quit') continue; // today isn't over
    total++;
    if (isDone(h, logs.get(d))) met++;
  }
  return total ? met / total : 0;
}

/** What to show on Today: is it due/relevant, done, and progress text. */
export function todayState(h: HabitDef, logs: LogMap, today: string) {
  const value = logs.get(today) ?? 0;
  if (h.kind === 'weekly') {
    const n = weekCount(logs, today);
    return { due: n < h.target || value > 0, done: value > 0, progress: `${n}/${h.target} this week`, value };
  }
  if (h.kind === 'quit') return { due: today >= h.start_day, done: value === 0, progress: value ? `${value} slip${value > 1 ? 's' : ''} today` : 'Clean today', value };
  return { due: isDue(h, today), done: isDone(h, value), progress: h.kind === 'count' ? `${value}/${h.target}` : value ? 'Done' : '', value };
}

/** Freezes still available in the Mon–Sun week containing `day` (one per week). */
export const freezesLeft = (logs: LogMap, day: string) => {
  for (let d = weekOf(day), i = 0; i < 7; i++, d = addDays(d, 1)) if (logs.get(d) === FROZEN) return 0;
  return 1;
};

/** Can `day` be frozen? A past, scheduled, missed day of a daily or counted habit, with this week's freeze unused. */
export const canFreeze = (h: HabitDef, logs: LogMap, day: string, today: string) =>
  (h.kind === 'yesno' || h.kind === 'count') && day < today && isDue(h, day) && !isDone(h, logs.get(day))
  && logs.get(day) !== FROZEN && freezesLeft(logs, day) > 0;

/**
 * The 21:00 "protect your streak" nudge: daily/counted habits due today, not done yet, with a streak of 2+.
 * Leads with the longest streak. null = nothing at risk (no notification).
 */
export function streakNudge(hs: { name: string; kind: HabitKind; streak: number; done: boolean; due: boolean }[]) {
  const risk = hs.filter((h) => (h.kind === 'yesno' || h.kind === 'count') && h.due && !h.done && h.streak >= 2).sort((a, b) => b.streak - a.streak);
  if (!risk.length) return null;
  const more = risk.length - 1;
  return line('streakNudge', { name: risk[0].name, streak: risk[0].streak, more: more ? ` +${more} more streak${more > 1 ? 's' : ''} waiting.` : '' });
}

export const STREAK_UNIT: Record<HabitKind, [string, string]> = {
  yesno: ['day', 'days'], count: ['day', 'days'], quit: ['clean day', 'clean days'], weekly: ['week', 'weeks'],
};
export const streakLabel = (kind: HabitKind, n: number) => `${n} ${STREAK_UNIT[kind][n === 1 ? 0 : 1]}`;
