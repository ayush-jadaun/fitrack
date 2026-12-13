import { db } from '../db';
import { listHabits } from './habits';
import { getKV, setKV } from './kv';
import { completionRate, weekCount } from '@/features/habits/logic';
import { dayStartMs, shift, type ReviewWeek } from '@/features/today/review';

const DISMISSED = 'today.reviewDismissed';
export const reviewDismissedKey = () => getKV(DISMISSED);
export const dismissReview = (key: string) => setKV(DISMISSED, key);

export type WeeklyReview = {
  workouts: number; prevWorkouts: number;
  spent: number; prevSpent: number; // paise
  habitPct: number | null; habits: number;
  tasksDone: number; prevTasksDone: number;
  lowest: { id: string; name: string; pct: number } | null;
};

/** Everything the review card shows: one aggregate query, one habits read, one attendance query, in parallel. */
export async function weeklyReview(w: ReviewWeek): Promise<WeeklyReview> {
  const [a, b] = [dayStartMs(w.start), dayStartMs(shift(w.end, 1))];
  const [pa, pb] = [dayStartMs(w.prevStart), a];
  const [agg, habits, logs, lowest] = await Promise.all([
    db.getFirstAsync<{ w: number; pw: number; s: number; ps: number; t: number; pt: number }>(
      `SELECT
        (SELECT COUNT(*) FROM workouts WHERE status = 'completed' AND start_time >= ? AND start_time < ?)
          + (SELECT COUNT(*) FROM runs WHERE status = 'completed' AND start_time >= ? AND start_time < ?) AS w,
        (SELECT COUNT(*) FROM workouts WHERE status = 'completed' AND start_time >= ? AND start_time < ?)
          + (SELECT COUNT(*) FROM runs WHERE status = 'completed' AND start_time >= ? AND start_time < ?) AS pw,
        (SELECT COALESCE(SUM(amount_paise), 0) FROM money_txns WHERE kind = 'expense' AND day BETWEEN ? AND ?) AS s,
        (SELECT COALESCE(SUM(amount_paise), 0) FROM money_txns WHERE kind = 'expense' AND day BETWEEN ? AND ?) AS ps,
        (SELECT COUNT(*) FROM task_items WHERE done_at >= ? AND done_at < ?) AS t,
        (SELECT COUNT(*) FROM task_items WHERE done_at >= ? AND done_at < ?) AS pt`,
      a, b, a, b, pa, pb, pa, pb, w.start, w.end, w.prevStart, w.prevEnd, a, b, pa, pb,
    ),
    listHabits(),
    db.getAllAsync<{ habit_id: string; day: string; value: number }>(
      'SELECT habit_id, day, value FROM habit_logs WHERE day BETWEEN ? AND ?', w.start, w.end),
    db.getFirstAsync<{ id: string; name: string; pct: number }>(
      `SELECT s.id, s.name,
        (s.initial_attended + COALESCE(SUM(r.status = 'present'), 0)) * 100.0
          / NULLIF(s.initial_total + COALESCE(SUM(r.status IN ('present', 'absent')), 0), 0) AS pct
       FROM att_subjects s LEFT JOIN att_records r ON r.subject_id = s.id
       WHERE s.archived = 0 GROUP BY s.id HAVING pct IS NOT NULL ORDER BY pct LIMIT 1`),
  ]);
  // habits: average of each habit's completion over the week (weekly-target habits: met or not)
  const rates = habits.filter((h) => h.start_day <= w.end).map((h) => {
    const l = new Map(logs.filter((x) => x.habit_id === h.id).map((x) => [x.day, x.value]));
    return h.kind === 'weekly' ? (weekCount(l, w.end) >= h.target ? 1 : 0) : completionRate(h, l, w.end, 7);
  });
  return {
    workouts: agg?.w ?? 0, prevWorkouts: agg?.pw ?? 0, spent: agg?.s ?? 0, prevSpent: agg?.ps ?? 0,
    tasksDone: agg?.t ?? 0, prevTasksDone: agg?.pt ?? 0,
    habitPct: rates.length ? Math.round((rates.reduce((x, y) => x + y, 0) / rates.length) * 100) : null, habits: rates.length,
    lowest: lowest ?? null,
  };
}
