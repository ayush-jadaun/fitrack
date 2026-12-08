// Personal records per exercise. Pure functions, no RN imports (runs under node tests).

export type PRSet = { exercise_id: string; workout_id: string; start_time: number; weight_kg: number; reps: number };
export type PRKind = 'heaviest' | 'max' | 'reps';
export type ExercisePR = {
  exercise_id: string;
  heaviest: PRSet | null; // heaviest weight lifted (ties: more reps wins)
  max: { set: PRSet; value: number } | null; // best estimated 1-rep max
  reps: PRSet | null; // most reps in one set (the record that matters for bodyweight moves)
  sessions: number;
  last: number;
};

/** Epley estimated 1RM, reps capped at 12 (same formula as the rest of the app). */
export const est1rm = (w: number, reps: number) => (reps <= 0 || w <= 0 ? 0 : reps === 1 ? w : w * (1 + Math.min(reps, 12) / 30));

const better = (a: PRSet | null, b: PRSet, f: (s: PRSet) => number, tie: (s: PRSet) => number) =>
  !a || f(b) > f(a) || (f(b) === f(a) && tie(b) > tie(a)) ? b : a;

/** Best sets per exercise from completed working sets. */
export function bestsByExercise(sets: PRSet[]): Map<string, ExercisePR> {
  const m = new Map<string, ExercisePR & { _w: Set<string> }>();
  for (const s of sets) {
    const p = m.get(s.exercise_id) ?? { exercise_id: s.exercise_id, heaviest: null, max: null, reps: null, sessions: 0, last: 0, _w: new Set<string>() };
    if (s.weight_kg > 0) p.heaviest = better(p.heaviest, s, (x) => x.weight_kg, (x) => x.reps);
    const e = est1rm(s.weight_kg, s.reps);
    if (e > 0 && (!p.max || e > p.max.value)) p.max = { set: s, value: e };
    if (s.reps > 0) p.reps = better(p.reps, s, (x) => x.reps, (x) => x.weight_kg);
    p._w.add(s.workout_id);
    p.sessions = p._w.size;
    p.last = Math.max(p.last, s.start_time);
    m.set(s.exercise_id, p);
  }
  return m;
}

export type NewPR = { exercise_id: string; kind: PRKind; set: PRSet; previous: number };

/**
 * Records set in one workout, compared with everything before it. First-ever sessions of an exercise
 * are not counted (nothing to beat). Weighted moves: heaviest weight and est. max; bodyweight: most reps.
 */
export function newPRs(sets: PRSet[], workoutId: string): NewPR[] {
  const cur = sets.find((s) => s.workout_id === workoutId);
  if (!cur) return [];
  const before = bestsByExercise(sets.filter((s) => s.start_time < cur.start_time && s.workout_id !== workoutId));
  const now = bestsByExercise(sets.filter((s) => s.workout_id === workoutId));
  const out: NewPR[] = [];
  for (const [id, n] of now) {
    const b = before.get(id);
    if (!b) continue;
    const weighted = (n.heaviest?.weight_kg ?? 0) > 0;
    if (weighted) {
      if (n.heaviest && n.heaviest.weight_kg > (b.heaviest?.weight_kg ?? 0)) out.push({ exercise_id: id, kind: 'heaviest', set: n.heaviest, previous: b.heaviest?.weight_kg ?? 0 });
      else if (n.max && n.max.value > (b.max?.value ?? 0) + 0.01) out.push({ exercise_id: id, kind: 'max', set: n.max.set, previous: b.max?.value ?? 0 });
    } else if (n.reps && n.reps.reps > (b.reps?.reps ?? 0)) {
      out.push({ exercise_id: id, kind: 'reps', set: n.reps, previous: b.reps?.reps ?? 0 });
    }
  }
  return out;
}
