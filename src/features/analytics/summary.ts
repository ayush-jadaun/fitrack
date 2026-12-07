import { DAY_MS, db, dayKey, startOfDay } from '@/database/db';
import { runsBetween } from '@/database/repositories/runs';
import { listWorkouts } from '@/database/repositories/workouts';
import { dailyTotals } from '@/database/repositories/nutrition';
import { series } from '@/database/repositories/body';
import type { Settings } from '@/hooks/useSettings';

/**
 * "Goal hit" is never an exact match. Macros: within 10 g (protein: 10 g short or any amount over;
 * carbs/fat: ±10 g). Calories: ±10 %. Water: 90 % or more.
 */
export const MACRO_TOL_G = 10;
export const proteinMet = (g: number, goal: number) => goal > 0 && g >= goal - MACRO_TOL_G;
export const macroMet = (g: number, goal: number) => goal > 0 && Math.abs(g - goal) <= MACRO_TOL_G;
export const kcalMet = (k: number, goal: number) => goal > 0 && Math.abs(k - goal) <= goal * 0.1;
export const waterMet = (ml: number, goal: number) => goal > 0 && ml >= goal * 0.9;

/** Monday 00:00 local of the week containing `t`. */
export function weekStart(t = Date.now()) {
  const d = new Date(startOfDay(t));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
export function monthStart(t = Date.now()) {
  const d = new Date(startOfDay(t));
  d.setDate(1);
  return d.getTime();
}

export type PeriodSummary = Awaited<ReturnType<typeof periodSummary>>;

/** Everything here is computed from persisted rows, never from UI state (PRD 11.5). */
export async function periodSummary(from: number, to: number, goals: Settings['goals']) {
  const [runs, workouts, food, weights] = await Promise.all([
    runsBetween(from, to),
    listWorkouts(1000, from, to),
    dailyTotals(dayKey(from), dayKey(to - 1)),
    series('weight', from),
  ]);
  const outdoor = runs.filter((r) => r.mode === 'run' || r.mode === 'treadmill');
  const runDist = outdoor.reduce((s, r) => s + (r.distance_m ?? 0), 0);
  const runTime = outdoor.reduce((s, r) => s + (r.moving_s ?? r.duration_s ?? 0), 0);
  const allDist = runs.reduce((s, r) => s + (r.distance_m ?? 0), 0);
  const w = weights.filter((x) => x.recorded_at < to);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const macroKcal = food.reduce((a, d) => ({ p: a.p + d.protein * 4, c: a.c + d.carbs * 4, f: a.f + d.fat * 9 }), { p: 0, c: 0, f: 0 });
  const macroTotal = macroKcal.p + macroKcal.c + macroKcal.f;
  return {
    runs: outdoor.length,
    walks: runs.length - outdoor.length,
    runDistance: runDist,
    totalDistance: allDist,
    avgPace: runDist > 0 ? (runTime / runDist) * 1000 : null,
    gymSessions: workouts.length,
    gymVolume: workouts.reduce((s, x) => s + x.volume, 0),
    gymMinutes: workouts.reduce((s, x) => s + ((x.end_time ?? x.start_time) - x.start_time) / 60000, 0),
    loggedDays: food.length,
    avgKcal: avg(food.map((d) => d.kcal)),
    avgProtein: avg(food.map((d) => d.protein)),
    // calorie target "met" = within ±10 %; protein met = within 10 g of target (137 of 144 g counts)
    kcalDaysMet: food.filter((d) => kcalMet(d.kcal, goals.kcal)).length,
    proteinDaysMet: food.filter((d) => proteinMet(d.protein, goals.protein)).length,
    macroSplit: macroTotal ? { p: macroKcal.p / macroTotal, c: macroKcal.c / macroTotal, f: macroKcal.f / macroTotal } : null,
    avgWeight: avg(w.map((x) => x.value)),
    runList: runs,
    workoutList: workouts,
  };
}

/** Distance per week for the last n weeks (oldest first). */
export async function weeklyDistance(n = 8) {
  const ws = weekStart();
  const from = ws - (n - 1) * 7 * DAY_MS;
  const runs = await runsBetween(from, ws + 7 * DAY_MS);
  return Array.from({ length: n }, (_, i) => {
    const a = from + i * 7 * DAY_MS;
    const d = runs.filter((r) => r.start_time >= a && r.start_time < a + 7 * DAY_MS).reduce((s, r) => s + (r.distance_m ?? 0), 0);
    return { start: a, distance_m: d };
  });
}

/** Monthly distance for the last n months. */
export async function monthlyDistance(n = 6) {
  const out: { start: number; distance_m: number; runs: number }[] = [];
  const d = new Date(monthStart());
  d.setMonth(d.getMonth() - (n - 1));
  for (let i = 0; i < n; i++) {
    const a = d.getTime();
    d.setMonth(d.getMonth() + 1);
    const rs = await runsBetween(a, d.getTime());
    out.push({ start: a, distance_m: rs.reduce((s, r) => s + (r.distance_m ?? 0), 0), runs: rs.length });
  }
  return out;
}

/** For each of the last 7 days: did a run/walk and/or a gym workout happen? */
export async function last7Activity() {
  const from = startOfDay() - 6 * DAY_MS;
  const rows = await db.getAllAsync<{ t: number; kind: string }>(
    `SELECT start_time AS t, 'run' AS kind FROM runs WHERE status = 'completed' AND start_time >= ?
     UNION ALL SELECT start_time, 'gym' FROM workouts WHERE status = 'completed' AND start_time >= ?`,
    from, from,
  );
  return Array.from({ length: 7 }, (_, i) => {
    const a = from + i * DAY_MS;
    const today = rows.filter((r) => r.t >= a && r.t < a + DAY_MS);
    return { day: a, run: today.some((r) => r.kind === 'run'), gym: today.some((r) => r.kind === 'gym') };
  });
}

export const DIST_BUCKETS = [[0, 3000], [3000, 5000], [5000, 10000], [10000, 21000], [21000, Infinity]] as const;
export async function distanceDistribution() {
  const rows = await db.getAllAsync<{ d: number }>("SELECT distance_m AS d FROM runs WHERE status = 'completed' AND mode IN ('run','treadmill')");
  return DIST_BUCKETS.map(([a, b]) => rows.filter((r) => r.d >= a && r.d < b).length);
}

export type DayActivity = { gymMin: number; volume: number; runKm: number; runMin: number; protein: number; kcal: number };

/** Per-day activity for the heatmap, keyed by local YYYY-MM-DD. Computed from persisted rows. */
export async function dailyActivity(days = 182) {
  const from = startOfDay() - (days - 1) * DAY_MS;
  const [gym, runs, food] = await Promise.all([
    db.getAllAsync<{ start_time: number; end_time: number | null; volume: number }>(
      `SELECT w.start_time, w.end_time, COALESCE((SELECT SUM(ws.weight_kg * ws.reps) FROM workout_sets ws JOIN workout_exercises we ON we.id = ws.workout_exercise_id
        WHERE we.workout_id = w.id AND ws.completed = 1 AND ws.set_type != 'warmup'), 0) AS volume
       FROM workouts w WHERE w.status = 'completed' AND w.start_time >= ?`, from),
    db.getAllAsync<{ start_time: number; distance_m: number | null; duration_s: number | null }>(
      "SELECT start_time, distance_m, duration_s FROM runs WHERE status = 'completed' AND start_time >= ?", from),
    dailyTotals(dayKey(from), dayKey()),
  ]);
  const m = new Map<string, DayActivity>();
  const get = (k: string) => m.get(k) ?? m.set(k, { gymMin: 0, volume: 0, runKm: 0, runMin: 0, protein: 0, kcal: 0 }).get(k)!;
  for (const w of gym) {
    const d = get(dayKey(w.start_time));
    d.gymMin += Math.min(240, ((w.end_time ?? w.start_time) - w.start_time) / 60000);
    d.volume += w.volume;
  }
  for (const r of runs) {
    const d = get(dayKey(r.start_time));
    d.runKm += (r.distance_m ?? 0) / 1000;
    d.runMin += (r.duration_s ?? 0) / 60;
  }
  for (const f of food) Object.assign(get(f.day), { protein: f.protein, kcal: f.kcal });
  return { from, days, byDay: m };
}

/** Consecutive-day streaks of training (gym or run). Today counts if done; otherwise the streak runs to yesterday. */
export function trainingStreaks(byDay: Map<string, DayActivity>, from: number, days: number) {
  const active = (t: number) => { const d = byDay.get(dayKey(t)); return !!d && (d.gymMin > 0 || d.runKm > 0); };
  let longest = 0, run = 0;
  for (let i = 0; i < days; i++) { run = active(from + i * DAY_MS) ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0;
  let t = startOfDay();
  if (!active(t)) t -= DAY_MS;
  while (t >= from && active(t)) { current++; t -= DAY_MS; }
  const total = Array.from({ length: days }, (_, i) => active(from + i * DAY_MS)).filter(Boolean).length;
  return { current, longest, total };
}
