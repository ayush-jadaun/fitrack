import { DAY_MS, db, dayKey, startOfDay } from '@/database/db';
import { latestValue, series } from '@/database/repositories/body';
import { dailyTotals, dayLogs, sumMacros } from '@/database/repositories/nutrition';
import { workoutCalories } from '@/database/repositories/workouts';
import { getSettings } from '@/hooks/useSettings';
import { ACTIVITY, bmr } from './targets';
import { forecast, weightSlopePerWeek } from './forecast';

/** Resting + daily-life burn (no workouts) from the saved profile. null if the profile is incomplete. */
async function baseBurn() {
  const { profile } = getSettings();
  const w = await latestValue('weight');
  if (!w || !profile.heightCm || !profile.birthYear) return null;
  const act = ACTIVITY.find((a) => a.key === profile.activity) ?? ACTIVITY[1];
  const rest = bmr({ sex: profile.sex, age: new Date().getFullYear() - profile.birthYear, heightCm: profile.heightCm, weightKg: w });
  return { kcal: rest * act.factor, rest, activityLabel: act.label, weightKg: w };
}

/** Estimated exercise kcal per local day from logged workouts and runs. */
async function exerciseByDay(from: number, weightKg: number) {
  const m = new Map<string, number>();
  const add = (t: number, k: number) => m.set(dayKey(t), (m.get(dayKey(t)) ?? 0) + k);
  for (const w of await db.getAllAsync<{ start_time: number; end_time: number | null }>("SELECT start_time, end_time FROM workouts WHERE status = 'completed' AND start_time >= ?", from)) {
    add(w.start_time, workoutCalories(w.start_time, w.end_time, weightKg));
  }
  for (const r of await db.getAllAsync<{ start_time: number; calories: number | null }>("SELECT start_time, calories FROM runs WHERE status = 'completed' AND start_time >= ?", from)) {
    add(r.start_time, r.calories ?? 0);
  }
  return m;
}

/**
 * Today's energy balance. Resting/daily-life burn accrues through the day, so "so far" prorates it
 * by time elapsed; "tonight" assumes you finish the day at your calorie target (or what you've eaten, if more).
 */
export async function todayEnergy() {
  const base = await baseBurn();
  if (!base) return null;
  const eatenM = sumMacros((await dayLogs(dayKey())).map((l) => l.m));
  const eaten = eatenM.kcal;
  // thermic effect of food: ~25% of protein kcal, ~7.5% of carb kcal, ~2% of fat kcal go into digestion.
  // Already inside the daily-life factor (~10% of intake), so shown for insight, not added again.
  const digestProtein = eatenM.protein * 4 * 0.25;
  const digestion = digestProtein + eatenM.carbs * 4 * 0.075 + eatenM.fat * 9 * 0.02;
  const exercise = (await exerciseByDay(startOfDay(), base.weightKg)).get(dayKey()) ?? 0;
  const dayFraction = Math.min(1, (Date.now() - startOfDay()) / DAY_MS);
  let burnSoFar = base.kcal * dayFraction + exercise;
  let burnDay = base.kcal + exercise;
  // A ring/watch measured today's active calories (Apple Health): resting + measured active + digestion.
  // Rest of the day still uses the estimate, so the morning doesn't look like a huge surplus.
  const ring = (await db.getFirstAsync<{ active_kcal: number | null }>('SELECT active_kcal FROM daily_health WHERE day = ?', dayKey())
    .catch(() => null))?.active_kcal ?? null;
  const measured = ring != null && ring >= 50;
  if (measured) {
    const estActiveDay = base.kcal - base.rest + exercise;
    burnSoFar = base.rest * dayFraction + ring + eaten * 0.1;
    burnDay = base.rest + ring + estActiveDay * (1 - dayFraction) + Math.max(eaten, getSettings().goals.kcal) * 0.1;
  }
  const target = getSettings().goals.kcal;
  return {
    eaten, exercise, burnSoFar, burnDay, target, burnSource: measured ? ('ring' as const) : ('estimate' as const), ringActive: measured ? ring : null,
    rest: base.rest, movement: base.kcal - base.rest, activityLabel: base.activityLabel, digestion, digestProtein,
    soFar: eaten - burnSoFar,
    tonight: Math.max(eaten, target) - burnDay,
  };
}

/**
 * Data-driven projection from the last `days` days: logged intake vs estimated burn,
 * actual training frequency and protein, plus the scale trend for a reality check.
 */
export async function buildForecast(days = 28) {
  const { goals, profile } = getSettings();
  const base = await baseBurn();
  if (!base) return null;
  const from = startOfDay() - (days - 1) * DAY_MS;
  // only count reasonably complete logging days (>= 800 kcal) so forgotten days don't fake a huge deficit
  const food = (await dailyTotals(dayKey(from), dayKey(Date.now() - DAY_MS))).filter((d) => d.kcal >= 800);
  const ex = await exerciseByDay(from, base.weightKg);
  const exAvg = [...ex.values()].reduce((a, b) => a + b, 0) / days;
  const gymCount = (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM workouts WHERE status = 'completed' AND start_time >= ?", from))?.n ?? 0;
  const gymPerWeek = (gymCount / days) * 7;
  const avgIntake = food.length ? food.reduce((a, d) => a + d.kcal, 0) / food.length : null;
  const avgProtein = food.length ? food.reduce((a, d) => a + d.protein, 0) / food.length : null;
  const burn = base.kcal + exAvg;
  const trend = weightSlopePerWeek(await series('weight', from));

  const input = (balance: number, protein: number, gym: number) => ({
    sex: profile.sex, weightKg: base.weightKg, trainingAge: profile.trainingAge,
    gymPerWeek: gym, proteinPerKg: protein / base.weightKg, dailyBalance: balance,
    bmi: profile.heightCm ? base.weightKg / (profile.heightCm / 100) ** 2 : undefined,
  });
  const current = avgIntake != null && avgProtein != null ? input(avgIntake - burn, avgProtein, gymPerWeek) : null;
  // on-plan burn assumes the planned training happens (net costs as in computeTargets)
  const plannedEx = (goals.weeklyGym * 2.5 * base.weightKg + goals.weeklyRunKm * 0.9 * base.weightKg) / 7; // same net costs as computeTargets
  const onPlan = input(goals.kcal - (base.kcal + Math.max(exAvg, plannedEx)), goals.protein, Math.max(gymPerWeek, goals.weeklyGym));
  return {
    loggedDays: food.length, days, avgIntake, avgProtein, burn, gymPerWeek, trendKgPerWeek: trend, weightKg: base.weightKg,
    current: current ? [4, 8, 12].map((w) => forecast(current, w)) : null,
    plan: [4, 8, 12].map((w) => forecast(onPlan, w)),
  };
}
