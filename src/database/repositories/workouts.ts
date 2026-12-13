import { buildReviews, PPL_WEEK, TEMPLATES, type DayType } from '@/features/workouts/split';
import { muscleLoad } from '@/features/workouts/muscles';
import { bestsByExercise, newPRs, type PRSet } from '@/features/workouts/prs';
import { goalProgress, sessionBests, type StrengthGoal } from '@/features/workouts/goals';
import { db, now, uuid } from '../db';

export type Exercise = {
  id: string; name: string; category: string; equipment: string;
  primary_muscles: string; secondary_muscles: string; instructions: string; is_custom: number;
};
export type SetType = 'warmup' | 'working' | 'drop' | 'failure';
export type WSet = { id: string; workout_exercise_id: string; set_number: number; weight_kg: number; reps: number; set_type: SetType; completed: number };
export type WExercise = { id: string; exercise_id: string; name: string; category: string; equipment: string; order_index: number; rest_s: number; notes: string | null; sets: WSet[] };
export type Workout = { id: string; routine_id: string | null; name: string; status: string; start_time: number; end_time: number | null; notes: string | null };

/** Epley estimated 1RM. Reps > 12 are unreliable, so capped. */
export const e1rm = (w: number, reps: number) => (reps <= 0 || w <= 0 ? 0 : reps === 1 ? w : w * (1 + Math.min(reps, 12) / 30));

// ---------- exercise library ----------
export const listExercises = (q = '', category = '', limit = -1, offset = 0) =>
  db.getAllAsync<Exercise>(
    `SELECT * FROM exercises WHERE (name LIKE ? OR primary_muscles LIKE ? OR secondary_muscles LIKE ?) AND (? = '' OR category = ?)
     ORDER BY name LIKE ? DESC, name LIMIT ? OFFSET ?`, `%${q}%`, `%${q}%`, `%${q}%`, category, category, `%${q}%`, limit, offset,
  );
export const getExercise = (id: string) => db.getFirstAsync<Exercise>('SELECT * FROM exercises WHERE id = ?', id);
export async function addCustomExercise(e: { name: string; category: string; equipment: string; primary_muscles?: string }) {
  const id = uuid(), t = now();
  await db.runAsync(
    'INSERT INTO exercises (id, name, category, equipment, primary_muscles, secondary_muscles, instructions, is_custom, created_at, updated_at) VALUES (?,?,?,?,?,?,?,1,?,?)',
    id, e.name, e.category, e.equipment, e.primary_muscles ?? '', '', '', t, t,
  );
  return id;
}

// ---------- routines ----------
export type Routine = { id: string; name: string; notes: string | null; count: number };
export type RoutineEx = { id: string; exercise_id: string; name: string; target_sets: number; target_reps: number; rest_s: number; sets_json: string | null };
export type PlanSet = { kg: number; reps: number };
/** Per-set targets of a routine exercise; old rows without sets_json expand to target_sets x target_reps. */
export function routineSets(re: Pick<RoutineEx, 'target_sets' | 'target_reps' | 'sets_json'>): PlanSet[] {
  try {
    const xs = re.sets_json ? (JSON.parse(re.sets_json) as PlanSet[]) : null;
    if (Array.isArray(xs) && xs.length) return xs;
  } catch { /* fall through */ }
  return Array.from({ length: re.target_sets }, () => ({ kg: 0, reps: re.target_reps }));
}

export const listRoutines = () =>
  db.getAllAsync<Routine>(
    'SELECT r.*, (SELECT COUNT(*) FROM routine_exercises re WHERE re.routine_id = r.id) AS count FROM routines r ORDER BY r.updated_at DESC',
  );
export const getRoutine = (id: string) => db.getFirstAsync<Routine>('SELECT *, 0 AS count FROM routines WHERE id = ?', id);
export const routineExercises = (id: string) =>
  db.getAllAsync<RoutineEx>(
    'SELECT re.id, re.exercise_id, e.name, re.target_sets, re.target_reps, re.rest_s, re.sets_json FROM routine_exercises re JOIN exercises e ON e.id = re.exercise_id WHERE re.routine_id = ? ORDER BY re.order_index',
    id,
  );

export async function saveRoutine(r: { id?: string; name: string; notes: string; items: { exercise_id: string; sets: PlanSet[]; rest_s: number }[] }) {
  const id = r.id ?? uuid(), t = now();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO routines (id, name, notes, created_at, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, notes = excluded.notes, updated_at = excluded.updated_at',
      id, r.name, r.notes, t, t,
    );
    await db.runAsync('DELETE FROM routine_exercises WHERE routine_id = ?', id);
    for (const [i, it] of r.items.entries()) {
      await db.runAsync(
        'INSERT INTO routine_exercises (id, routine_id, exercise_id, order_index, target_sets, target_reps, rest_s, sets_json) VALUES (?,?,?,?,?,?,?,?)',
        uuid(), id, it.exercise_id, i, it.sets.length, it.sets[0]?.reps ?? 10, it.rest_s, JSON.stringify(it.sets),
      );
    }
  });
  return id;
}
export const deleteRoutine = (id: string) => db.runAsync('DELETE FROM routines WHERE id = ?', id);

// ---------- active workout: every change is persisted immediately ----------
export const getActiveWorkout = () => db.getFirstAsync<Workout>("SELECT * FROM workouts WHERE status = 'active' LIMIT 1");

/** Start a workout from zero, one or several routines (e.g. today's plan: Chest + Legs). */
/** `past` = logging a session after the fact: times are fixed up front, no live timer. */
export async function startWorkout(routineIds: string | string[] = [], past?: { start: number; end: number }) {
  const existing = await getActiveWorkout();
  if (existing) return existing.id; // never create a duplicate
  const ids = Array.isArray(routineIds) ? routineIds : [routineIds];
  const routines = (await Promise.all(ids.map(getRoutine))).filter((r): r is Routine => !!r);
  const id = uuid(), t = now();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "INSERT INTO workouts (id, routine_id, name, status, start_time, end_time, notes, created_at, updated_at) VALUES (?,?,?, 'active', ?, ?, ?, ?, ?)",
      id, routines[0]?.id ?? null, routines.map((r) => r.name).join(' + ') || 'Workout', past?.start ?? t, past?.end ?? null,
      routines.map((r) => r.notes).filter(Boolean).join('\n') || null, t, t,
    );
    let order = 0;
    const seen = new Set<string>(); // same exercise in two routines -> log it once
    for (const r of routines) {
      for (const re of await routineExercises(r.id)) {
        if (seen.has(re.exercise_id)) continue;
        seen.add(re.exercise_id);
        const weId = await addWorkoutExerciseRow(id, re.exercise_id, order++, re.rest_s);
        const prev = (await previousSets(re.exercise_id, id)).filter((x) => x.set_type !== 'warmup');
        for (const [s, p] of routineSets(re).entries()) {
          // planned weight wins; otherwise last session's, so logging a set is one tap
          await addSet(weId, s + 1, p.kg || (prev[s]?.weight_kg ?? prev[prev.length - 1]?.weight_kg ?? 0), p.reps, 'working');
        }
      }
    }
  });
  return id;
}

// ---------- weekly plan: day of week (0 = Sun) -> routines ----------
export type PlanEntry = { dow: number; routine_id: string; name: string; count: number };
export const getPlan = () =>
  db.getAllAsync<PlanEntry>(
    `SELECT p.dow, p.routine_id, r.name, (SELECT COUNT(*) FROM routine_exercises re WHERE re.routine_id = r.id) AS count
     FROM weekly_plan p JOIN routines r ON r.id = p.routine_id ORDER BY p.dow, p.order_index`,
  );
export async function setPlanDay(dow: number, routineIds: string[]) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM weekly_plan WHERE dow = ?', dow);
    for (const [i, rid] of routineIds.entries()) {
      await db.runAsync('INSERT INTO weekly_plan (id, dow, routine_id, order_index) VALUES (?,?,?,?)', uuid(), dow, rid, i);
    }
  });
}

async function addWorkoutExerciseRow(workoutId: string, exerciseId: string, order: number, rest = 90) {
  const id = uuid();
  await db.runAsync('INSERT INTO workout_exercises (id, workout_id, exercise_id, order_index, rest_s) VALUES (?,?,?,?,?)', id, workoutId, exerciseId, order, rest);
  return id;
}

export async function addExerciseToWorkout(workoutId: string, exerciseId: string) {
  const r = await db.getFirstAsync<{ n: number }>('SELECT COALESCE(MAX(order_index) + 1, 0) AS n FROM workout_exercises WHERE workout_id = ?', workoutId);
  const weId = await addWorkoutExerciseRow(workoutId, exerciseId, r?.n ?? 0);
  const prev = (await previousSets(exerciseId, workoutId)).filter((x) => x.set_type !== 'warmup')[0];
  await addSet(weId, 1, prev?.weight_kg ?? 0, prev?.reps ?? 10, 'working');
}

export async function addSet(weId: string, n: number, weight: number, reps: number, type: SetType = 'working') {
  await db.runAsync(
    'INSERT INTO workout_sets (id, workout_exercise_id, set_number, weight_kg, reps, set_type, completed) VALUES (?,?,?,?,?,?,0)',
    uuid(), weId, n, weight, reps, type,
  );
}
export const updateSet = (id: string, p: Partial<Pick<WSet, 'weight_kg' | 'reps' | 'set_type' | 'completed'>>) => {
  const keys = Object.keys(p) as (keyof typeof p)[];
  if (!keys.length) return Promise.resolve();
  return db.runAsync(
    `UPDATE workout_sets SET ${keys.map((k) => `${k} = ?`).join(', ')}${p.completed != null ? ', completed_at = ?' : ''} WHERE id = ?`,
    ...keys.map((k) => p[k] as string | number), ...(p.completed != null ? [p.completed ? now() : null] : []), id,
  );
};
export async function deleteSet(s: WSet) {
  await db.runAsync('DELETE FROM workout_sets WHERE id = ?', s.id);
  await db.runAsync('UPDATE workout_sets SET set_number = set_number - 1 WHERE workout_exercise_id = ? AND set_number > ?', s.workout_exercise_id, s.set_number);
}
/** Undo for deleteSet: put the set back at its old position. */
export async function restoreSet(s: WSet) {
  await db.runAsync('UPDATE workout_sets SET set_number = set_number + 1 WHERE workout_exercise_id = ? AND set_number >= ?', s.workout_exercise_id, s.set_number);
  await db.runAsync(
    'INSERT INTO workout_sets (id, workout_exercise_id, set_number, weight_kg, reps, set_type, completed) VALUES (?,?,?,?,?,?,?)',
    s.id, s.workout_exercise_id, s.set_number, s.weight_kg, s.reps, s.set_type, s.completed,
  );
}
/** Undo for removeWorkoutExercise: re-insert the exercise row and its sets with their original ids. */
export async function restoreWorkoutExercise(workoutId: string, ex: WExercise) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('INSERT INTO workout_exercises (id, workout_id, exercise_id, order_index, rest_s, notes) VALUES (?,?,?,?,?,?)',
      ex.id, workoutId, ex.exercise_id, ex.order_index, ex.rest_s, ex.notes);
    for (const s of ex.sets) await restoreSet(s);
  });
}
/** Top of the planned rep range for an exercise (most recently edited routine using it), or null if unplanned. */
export async function repTarget(exerciseId: string) {
  const re = await db.getFirstAsync<RoutineEx>(
    `SELECT re.* FROM routine_exercises re JOIN routines r ON r.id = re.routine_id WHERE re.exercise_id = ? ORDER BY r.updated_at DESC LIMIT 1`, exerciseId,
  );
  return re ? Math.max(...routineSets(re).map((x) => x.reps)) : null;
}
export const setExerciseRest = (weId: string, s: number) => db.runAsync('UPDATE workout_exercises SET rest_s = ? WHERE id = ?', s, weId);
export const removeWorkoutExercise = (weId: string) => db.runAsync('DELETE FROM workout_exercises WHERE id = ?', weId);
export const setWorkoutMeta = (id: string, p: { name?: string; notes?: string }) =>
  db.runAsync('UPDATE workouts SET name = COALESCE(?, name), notes = COALESCE(?, notes), updated_at = ? WHERE id = ?', p.name ?? null, p.notes ?? null, now(), id);

export async function workoutDetail(id: string) {
  const w = await db.getFirstAsync<Workout>('SELECT * FROM workouts WHERE id = ?', id);
  if (!w) return null;
  const exs = await db.getAllAsync<Omit<WExercise, 'sets'>>(
    'SELECT we.id, we.exercise_id, e.name, e.category, e.equipment, we.order_index, we.rest_s, we.notes FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id WHERE we.workout_id = ? ORDER BY we.order_index',
    id,
  );
  const sets = await db.getAllAsync<WSet>(
    'SELECT ws.* FROM workout_sets ws JOIN workout_exercises we ON we.id = ws.workout_exercise_id WHERE we.workout_id = ? ORDER BY ws.set_number',
    id,
  );
  return { ...w, exercises: exs.map((e) => ({ ...e, sets: sets.filter((s) => s.workout_exercise_id === e.id) })) };
}

/** Sets from the most recent completed workout containing this exercise. */
export async function previousSets(exerciseId: string, excludeWorkoutId = '') {
  const we = await db.getFirstAsync<{ id: string }>(
    `SELECT we.id FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.status = 'completed' AND w.id != ? ORDER BY w.start_time DESC LIMIT 1`,
    exerciseId, excludeWorkoutId,
  );
  return we ? db.getAllAsync<WSet>('SELECT * FROM workout_sets WHERE workout_exercise_id = ? AND completed = 1 ORDER BY set_number', we.id) : [];
}

/** Finish: drop unfinished sets and empty exercises, then mark completed. Returns false if nothing was logged. */
export async function finishWorkout(id: string) {
  let kept = false;
  await db.withTransactionAsync(async () => {
    // past log: every set with reps counts, ticked or not
    await db.runAsync(
      `UPDATE workout_sets SET completed = 1, completed_at = (SELECT start_time FROM workouts WHERE id = ?)
       WHERE completed = 0 AND reps > 0 AND workout_exercise_id IN (SELECT we.id FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id WHERE w.id = ? AND w.end_time IS NOT NULL)`,
      id, id,
    );
    await db.runAsync(
      'DELETE FROM workout_sets WHERE completed = 0 AND workout_exercise_id IN (SELECT id FROM workout_exercises WHERE workout_id = ?)', id,
    );
    await db.runAsync('DELETE FROM workout_exercises WHERE workout_id = ? AND id NOT IN (SELECT workout_exercise_id FROM workout_sets)', id);
    const n = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM workout_exercises WHERE workout_id = ?', id);
    kept = (n?.n ?? 0) > 0;
    await db.runAsync("UPDATE workouts SET status = 'completed', end_time = COALESCE(end_time, ?), updated_at = ? WHERE id = ?", now(), now(), id);
  });
  return kept;
}
/** Reopen a finished workout for editing in the logger (keeps its times, so it behaves like a past log). */
export async function reopenWorkout(id: string) {
  const a = await getActiveWorkout();
  if (a && a.id !== id) throw new Error('Finish your current workout first.');
  await db.runAsync("UPDATE workouts SET status = 'active', updated_at = ? WHERE id = ? AND end_time IS NOT NULL", now(), id);
}
export const deleteWorkout = (id: string) => db.runAsync('DELETE FROM workouts WHERE id = ?', id);

// ---------- history & analytics ----------
export type WorkoutSummary = Workout & { volume: number; sets: number; exercises: number };
export const listWorkouts = (limit = 100, from = 0, to = 8.64e15, offset = 0) =>
  db.getAllAsync<WorkoutSummary>(
    `SELECT w.*, COALESCE(SUM(CASE WHEN ws.set_type != 'warmup' THEN ws.weight_kg * ws.reps END), 0) AS volume,
            COUNT(ws.id) AS sets, COUNT(DISTINCT we.id) AS exercises
     FROM workouts w LEFT JOIN workout_exercises we ON we.workout_id = w.id LEFT JOIN workout_sets ws ON ws.workout_exercise_id = we.id AND ws.completed = 1
     WHERE w.status = 'completed' AND w.start_time >= ? AND w.start_time < ?
     GROUP BY w.id ORDER BY w.start_time DESC LIMIT ? OFFSET ?`,
    from, to, limit, offset,
  );

export type SetRow = { workout_id: string; start_time: number; weight_kg: number; reps: number; set_type: SetType };
export const exerciseHistory = (exerciseId: string) =>
  db.getAllAsync<SetRow>(
    `SELECT w.id AS workout_id, w.start_time, ws.weight_kg, ws.reps, ws.set_type
     FROM workout_sets ws JOIN workout_exercises we ON we.id = ws.workout_exercise_id JOIN workouts w ON w.id = we.workout_id
     WHERE we.exercise_id = ? AND w.status = 'completed' AND ws.completed = 1 ORDER BY w.start_time`,
    exerciseId,
  );

/** Per-exercise PRs: heaviest weight, most reps, best e1RM, best session volume. */
export function exercisePRs(rows: SetRow[]) {
  const work = rows.filter((r) => r.set_type !== 'warmup');
  const pick = (f: (r: SetRow) => number) => work.reduce<SetRow | null>((b, r) => (!b || f(r) > f(b) ? r : b), null);
  const vol = new Map<string, { v: number; t: number }>();
  for (const r of work) vol.set(r.workout_id, { v: (vol.get(r.workout_id)?.v ?? 0) + r.weight_kg * r.reps, t: r.start_time });
  const bestVol = [...vol.values()].reduce<{ v: number; t: number } | null>((b, x) => (!b || x.v > b.v ? x : b), null);
  return { heaviest: pick((r) => r.weight_kg), mostReps: pick((r) => r.reps), bestE1rm: pick((r) => e1rm(r.weight_kg, r.reps)), bestVolume: bestVol };
}

/** Per-session best e1RM and top set, for trend charts. */
export function sessionsSeries(rows: SetRow[]) {
  const m = new Map<string, { t: number; e1rm: number; top: SetRow; volume: number }>();
  for (const r of rows.filter((x) => x.set_type !== 'warmup')) {
    const cur = m.get(r.workout_id) ?? { t: r.start_time, e1rm: 0, top: r, volume: 0 };
    const e = e1rm(r.weight_kg, r.reps);
    if (e > cur.e1rm) { cur.e1rm = e; cur.top = r; }
    cur.volume += r.weight_kg * r.reps;
    m.set(r.workout_id, cur);
  }
  return [...m.values()].sort((a, b) => a.t - b.t);
}

/** Every completed working set (for personal records). */
export const prSets = () =>
  db.getAllAsync<PRSet>(
    `SELECT we.exercise_id, w.id AS workout_id, w.start_time, ws.weight_kg, ws.reps
     FROM workout_sets ws JOIN workout_exercises we ON we.id = ws.workout_exercise_id JOIN workouts w ON w.id = we.workout_id
     WHERE w.status = 'completed' AND ws.completed = 1 AND ws.set_type != 'warmup'`,
  );
export async function allPRs() {
  const [sets, names] = await Promise.all([prSets(), db.getAllAsync<{ id: string; name: string; equipment: string }>('SELECT id, name, equipment FROM exercises')]);
  const nm = new Map(names.map((n) => [n.id, n]));
  return [...bestsByExercise(sets).values()]
    .map((p) => ({ ...p, name: nm.get(p.exercise_id)?.name ?? '?', equipment: nm.get(p.exercise_id)?.equipment ?? '' }))
    .sort((a, b) => b.last - a.last);
}
export async function workoutNewPRs(workoutId: string) {
  return newPRs(await prSets(), workoutId);
}

// ---------- strength goals ----------
export type GoalRow = StrengthGoal & { name: string; equipment: string };
export async function goalsWithProgress() {
  const [goals, sets] = await Promise.all([
    db.getAllAsync<GoalRow>('SELECT g.*, e.name, e.equipment FROM strength_goals g JOIN exercises e ON e.id = g.exercise_id ORDER BY g.created_at'),
    prSets(),
  ]);
  // auto = date a logged set reached it (null if only ticked by hand), so the UI knows what can be unticked
  return goals.map((g) => ({ ...g, p: goalProgress(g, sets), auto: goalProgress({ ...g, achieved_at: null }, sets).achievedAt }));
}
export async function addGoal(g: { exercise_id: string; target_kg: number; reps: number; deadline: number | null }) {
  const t = now();
  await db.runAsync('INSERT INTO strength_goals (id, exercise_id, target_kg, reps, deadline, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
    uuid(), g.exercise_id, g.target_kg, g.reps, g.deadline, t, t);
}
/** One exercise's goal ladder plus its session-best history, for the goal detail screen. */
export async function goalLadder(exerciseId: string) {
  const [all, sets] = await Promise.all([goalsWithProgress(), prSets()]);
  const steps = all.filter((g) => g.exercise_id === exerciseId).sort((a, b) => a.target_kg - b.target_kg);
  const reps = steps[0]?.reps ?? 1;
  return { steps, reps, name: steps[0]?.name ?? '', sessions: sessionBests(sets, exerciseId, reps) };
}
export const deleteGoalsFor = (exerciseId: string) => db.runAsync('DELETE FROM strength_goals WHERE exercise_id = ?', exerciseId);
export const deleteGoal = (id: string) => db.runAsync('DELETE FROM strength_goals WHERE id = ?', id);
/** Tick / untick a step by hand (e.g. reached on a day you didn't log). */
export const setGoalAchieved = (id: string, at: number | null) =>
  db.runAsync('UPDATE strength_goals SET achieved_at = ?, updated_at = ? WHERE id = ?', at, now(), id);
/** Stamp goals reached by any logged set; returns the ones newly reached (for the finish screen). */
export async function syncGoalAchievements() {
  const fresh: GoalRow[] = [];
  for (const g of await goalsWithProgress()) {
    if (!g.achieved_at && g.p.achievedAt) {
      await db.runAsync('UPDATE strength_goals SET achieved_at = ?, updated_at = ? WHERE id = ?', g.p.achievedAt, now(), g.id);
      fresh.push(g);
    }
  }
  return fresh;
}

export const muscleVolume = (from: number, to: number) =>
  db.getAllAsync<{ category: string; volume: number; sets: number }>(
    `SELECT e.category, SUM(ws.weight_kg * ws.reps) AS volume, COUNT(*) AS sets
     FROM workout_sets ws JOIN workout_exercises we ON we.id = ws.workout_exercise_id JOIN workouts w ON w.id = we.workout_id JOIN exercises e ON e.id = we.exercise_id
     WHERE w.status = 'completed' AND ws.completed = 1 AND ws.set_type != 'warmup' AND w.start_time >= ? AND w.start_time < ?
     GROUP BY e.category ORDER BY volume DESC`,
    from, to,
  );

export const loggedExercises = () =>
  db.getAllAsync<{ id: string; name: string; sessions: number }>(
    `SELECT e.id, e.name, COUNT(DISTINCT we.workout_id) AS sessions FROM exercises e JOIN workout_exercises we ON we.exercise_id = e.id
     JOIN workouts w ON w.id = we.workout_id WHERE w.status = 'completed' GROUP BY e.id ORDER BY sessions DESC`,
  );

/** Every trained exercise with sessions, last trained, and heaviest working set now vs in its first session. */
export type StrengthItem = { id: string; name: string; equipment: string; sessions: number; last: number; best: number; first_top: number | null };
export const strengthList = () =>
  db.getAllAsync<StrengthItem>(
    `WITH s AS (
       SELECT we.exercise_id AS ex, w.start_time AS t,
         MAX(CASE WHEN ws.completed = 1 AND ws.set_type != 'warmup' THEN ws.weight_kg END) AS top
       FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id
       LEFT JOIN workout_sets ws ON ws.workout_exercise_id = we.id
       WHERE w.status = 'completed' GROUP BY we.exercise_id, w.id)
     SELECT e.id, e.name, e.equipment, COUNT(*) AS sessions, MAX(s.t) AS last, COALESCE(MAX(s.top), 0) AS best,
       (SELECT s2.top FROM s s2 WHERE s2.ex = e.id ORDER BY s2.t LIMIT 1) AS first_top
     FROM s JOIN exercises e ON e.id = s.ex GROUP BY e.id ORDER BY last DESC`,
  );

/**
 * Estimated gym calories ABOVE resting (Home already counts resting burn, so gross MET would double-count it).
 * Compendium of Physical Activities: resistance training, multiple exercises, 8-15 reps ≈ 3.5 MET averaged
 * over a session incl. rest between sets. Net kcal = (MET − 1) × kg × hours ≈ 2.5 kcal/kg/h.
 */
export const GYM_MET = 3.5;
export const workoutCalories = (startMs: number, endMs: number | null, weightKg: number | null) =>
  (GYM_MET - 1) * (weightKg ?? 70) * Math.max(0, ((endMs ?? Date.now()) - startMs) / 3_600_000);

/** Muscle map: last-4-weeks load per muscle group, plus every exercise's muscles (for suggestions). */
export async function muscleMap() {
  const [sets, exercises] = await Promise.all([
    prSets(),
    db.getAllAsync<{ id: string; name: string; primary_muscles: string; secondary_muscles: string }>(
      'SELECT id, name, primary_muscles, secondary_muscles FROM exercises'),
  ]);
  return { load: muscleLoad(sets, exercises), exercises };
}

/** Session reviews (score, what was good, what to fix) for workouts since a time, plus raw data for week/month ratings. */
export async function reviewData(since: number) {
  const [sets, exercises] = await Promise.all([
    prSets(),
    db.getAllAsync<{ id: string; name: string; primary_muscles: string; secondary_muscles: string }>(
      'SELECT id, name, primary_muscles, secondary_muscles FROM exercises'),
  ]);
  return { reviews: buildReviews(sets, exercises, since), sets, exercises };
}

/** Create Push / Pull / Legs routines (exercises pre-filled, last used weights) and put them on Mon–Sat. */
export async function buildPPLPlan() {
  const [exs, sets, routines] = await Promise.all([db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM exercises'), prSets(), listRoutines()]);
  const byName = new Map(exs.map((e) => [e.name, e.id]));
  const lastKg = (id: string) => {
    const mine = sets.filter((s) => s.exercise_id === id);
    if (!mine.length) return 0;
    const t = Math.max(...mine.map((s) => s.start_time));
    return Math.max(...mine.filter((s) => s.start_time === t).map((s) => s.weight_kg));
  };
  const ids = {} as Record<DayType, string>;
  for (const d of ['Push', 'Pull', 'Legs'] as DayType[]) {
    const name = `${d} day`;
    ids[d] = await saveRoutine({
      id: routines.find((r) => r.name === name)?.id, name, notes: 'Made by Plan my week',
      items: TEMPLATES[d].filter((t) => byName.has(t.name)).map((t) => {
        const id = byName.get(t.name)!;
        return { exercise_id: id, rest_s: 90, sets: Array.from({ length: t.sets }, () => ({ kg: lastKg(id), reps: t.reps })) };
      }),
    });
  }
  for (const [dow, d] of PPL_WEEK.entries()) await setPlanDay(dow, d ? [ids[d]] : []);
}
