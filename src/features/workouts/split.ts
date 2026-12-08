// Push/Pull/Legs ×2 planner, workout review score, and week rating. Pure (node tests).
import { GROUPS, SMALL, muscleLoad, toGroups, type Group, type LoadSet, type MuscleEx } from './muscles.ts';

export type DayType = 'Push' | 'Pull' | 'Legs';
export type TItem = { name: string; sets: number; reps: number };

/** Beginner-friendly PPL, ~10–12 sets per muscle per week when run twice. Machines first: easy to learn and load. */
export const TEMPLATES: Record<DayType, TItem[]> = {
  Push: [
    { name: 'Chest Press Machine', sets: 3, reps: 10 }, { name: 'Incline Dumbbell Press', sets: 3, reps: 10 },
    { name: 'Shoulder Press Machine', sets: 3, reps: 10 }, { name: 'Lateral Raise', sets: 3, reps: 15 },
    { name: 'Triceps Pushdown', sets: 3, reps: 12 }, { name: 'Overhead Triceps Extension', sets: 2, reps: 12 },
  ],
  Pull: [
    { name: 'Lat Pulldown', sets: 3, reps: 10 }, { name: 'Seated Cable Row', sets: 3, reps: 10 },
    { name: 'Face Pull', sets: 3, reps: 15 }, { name: 'Dumbbell Curl', sets: 3, reps: 12 },
    { name: 'Hammer Curl', sets: 2, reps: 12 }, { name: 'Cable Crunch', sets: 3, reps: 15 },
  ],
  Legs: [
    { name: 'Leg Press', sets: 3, reps: 12 }, { name: 'Romanian Deadlift', sets: 3, reps: 10 },
    { name: 'Leg Curl', sets: 3, reps: 12 }, { name: 'Leg Extension', sets: 3, reps: 12 },
    { name: 'Hip Adduction Machine (inner thigh)', sets: 2, reps: 15 }, { name: 'Hip Abduction Machine (outer thigh)', sets: 2, reps: 15 },
    { name: 'Calf Raise Machine (toe raise)', sets: 3, reps: 15 }, { name: 'Cable Crunch', sets: 3, reps: 15 },
  ],
};
/** dow (0 = Sunday) → day. Legs on Monday, then push/pull, every muscle twice. */
export const PPL_WEEK: (DayType | null)[] = [null, 'Legs', 'Push', 'Pull', 'Legs', 'Push', 'Pull'];

export const DAY_MUSCLES: Record<DayType, Group[]> = {
  Legs: ['quads', 'hamstrings', 'glutes', 'adductors', 'calves', 'abs'],
  Push: ['chest', 'upper_chest', 'front_delts', 'side_delts', 'triceps'],
  Pull: ['lats', 'mid_back', 'rear_delts', 'biceps', 'abs'],
};
const FIX: Partial<Record<Group, string>> = {
  quads: 'Leg Press or Leg Extension, 3×12', hamstrings: 'Leg Curl or Romanian Deadlift, 3×10', glutes: 'Hip Thrust or Leg Press, 3×10',
  adductors: 'Hip Adduction Machine, 2×15', calves: 'Calf Raise, 3×15', abs: 'Cable Crunch, 3×15',
  chest: 'Chest Press Machine, 3×10', upper_chest: 'Incline Dumbbell Press, 3×10', front_delts: 'Shoulder Press Machine, 3×10',
  side_delts: 'Lateral Raise, 3×15', triceps: 'Triceps Pushdown, 3×12', lats: 'Lat Pulldown, 3×10', mid_back: 'Seated Cable Row, 3×10',
  rear_delts: 'Face Pull, 3×15', biceps: 'Dumbbell Curl, 3×12',
};

export type RevEx = MuscleEx & { name: string; sets: { kg: number; reps: number }[]; prevBest: number | null };

export function dayType(ex: RevEx[]): DayType {
  const score = (d: DayType) => ex.reduce((n, e) => n + (toGroups(e.primary_muscles).some((g) => DAY_MUSCLES[d].includes(g)) ? e.sets.length : 0), 0);
  return (['Legs', 'Push', 'Pull'] as DayType[]).reduce((a, b) => (score(b) > score(a) ? b : a));
}

/**
 * Score out of 100: volume 40 (16 working sets ≈ a full hour), coverage 30 (that day's muscles all hit),
 * quality 30 (3+ sets per exercise, reps in the 6–20 growth range).
 */
export function reviewWorkout(ex: RevEx[]) {
  const done = ex.filter((e) => e.sets.length);
  const all = done.flatMap((e) => e.sets);
  const type = dayType(done);
  const hit = new Set(done.flatMap((e) => toGroups(e.primary_muscles)));
  const missing = DAY_MUSCLES[type].filter((g) => !hit.has(g));
  const volume = Math.min(1, all.length / 16);
  const coverage = 1 - missing.length / DAY_MUSCLES[type].length;
  const quality = done.length ? 0.5 * (done.filter((e) => e.sets.length >= 3).length / done.length) + 0.5 * (all.filter((s) => s.reps >= 6 && s.reps <= 20).length / all.length) : 0;
  const score = Math.round(40 * volume + 30 * coverage + 30 * quality);

  const good: string[] = [], fix: string[] = [];
  if (all.length >= 16) good.push(`Solid volume: ${all.length} working sets`);
  else fix.push(`Only ${all.length} working sets. Aim for 16–20 in an hour (3 per exercise).`);
  if (!missing.length) good.push(`Hit every ${type.toLowerCase()} muscle`);
  for (const g of missing) fix.push(`No ${GROUPS[g].toLowerCase()}: add ${FIX[g] ?? 'one exercise, 3 sets'}`);
  const few = done.filter((e) => e.sets.length < 3);
  if (few.length) fix.push(`${few.map((e) => e.name).join(', ')}: make ${few.length === 1 ? 'it' : 'each'} 3 sets`);
  for (const e of done) {
    const top = Math.max(...e.sets.map((s) => s.kg));
    const minReps = Math.min(...e.sets.map((s) => s.reps));
    if (minReps < 5) fix.push(`${e.name}: ${minReps} reps is too few to grow. Go lighter, 8–15 reps.`);
    if (e.prevBest != null && top > e.prevBest) good.push(`${e.name}: up ${Math.round((top - e.prevBest) * 10) / 10} kg on your best`);
  }
  if (done.length && !few.length) good.push('3+ sets on every exercise');

  const perMuscle = muscleLoad(done.flatMap((e) => e.sets.map(() => ({ exercise_id: e.id, start_time: 1 }))), done, 1, 1);
  return { score, type, sets: all.length, missing, good, fix, perMuscle };
}

/** Group raw sets into per-workout reviews (since a time), with each exercise's previous best for progress notes. */
export function buildReviews(
  sets: (LoadSet & { workout_id: string; weight_kg: number; reps: number })[],
  exs: (MuscleEx & { name: string })[], since: number,
) {
  const byId = new Map(exs.map((e) => [e.id, e]));
  const ws = new Map<string, { start: number; ex: Map<string, RevEx> }>();
  for (const s of [...sets].sort((a, b) => a.start_time - b.start_time)) {
    if (s.start_time < since) continue;
    const meta = byId.get(s.exercise_id);
    if (!meta) continue;
    const w = ws.get(s.workout_id) ?? { start: s.start_time, ex: new Map() };
    ws.set(s.workout_id, w);
    if (!w.ex.has(s.exercise_id)) {
      const prev = sets.filter((p) => p.exercise_id === s.exercise_id && p.start_time < s.start_time);
      w.ex.set(s.exercise_id, { ...meta, sets: [], prevBest: prev.length ? Math.max(...prev.map((p) => p.weight_kg)) : null });
    }
    w.ex.get(s.exercise_id)!.sets.push({ kg: s.weight_kg, reps: s.reps });
  }
  return [...ws.entries()].map(([id, w]) => ({ id, start: w.start, ...reviewWorkout([...w.ex.values()]) }));
}

/** Week score out of 100: sessions vs goal 30, big-muscle volume (toward 10 sets each) 40, average session score 30. */
export function rateWeek(sessionScores: number[], weekLoad: ReturnType<typeof muscleLoad>, goalSessions: number) {
  const big = (Object.keys(GROUPS) as Group[]).filter((g) => !SMALL.includes(g));
  const coverage = big.reduce((n, g) => n + Math.min(1, weekLoad[g].perWeek / 10), 0) / big.length;
  const sessions = Math.min(1, sessionScores.length / Math.max(1, goalSessions));
  const avg = sessionScores.length ? sessionScores.reduce((a, b) => a + b) / sessionScores.length : 0;
  return { score: Math.round(30 * sessions + 40 * coverage + 0.3 * avg), coverage, sessions, avg };
}
