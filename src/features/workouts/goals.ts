// Strength goals: "Chest press 30 kg (for N reps) by a date". Pure functions, no RN imports (node tests).
import type { PRSet } from './prs.ts';

export type StrengthGoal = { id: string; exercise_id: string; target_kg: number; reps: number; deadline: number | null; achieved_at: number | null };

const DAY = 86_400_000;

/** "12 days", "5 weeks", "3 months": the unit that reads naturally for the span. */
export function fmtSpan(days: number) {
  const d = Math.max(0, Math.round(days));
  if (d < 14) return `${d} day${d === 1 ? '' : 's'}`;
  if (d < 60) return `${Math.round(d / 7)} weeks`;
  return `${Math.round(d / 30.4)} months`;
}

/** Best qualifying weight per session (sets with at least `reps` reps), oldest first: the goal chart's line. */
export function sessionBests(sets: PRSet[], exerciseId: string, reps: number) {
  const m = new Map<string, { t: number; w: number }>();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId || s.reps < reps || s.weight_kg <= 0) continue;
    const cur = m.get(s.workout_id);
    if (!cur || s.weight_kg > cur.w) m.set(s.workout_id, { t: s.start_time, w: s.weight_kg });
  }
  return [...m.values()].sort((a, b) => a.t - b.t);
}

/**
 * Where a goal stands, from that exercise's completed working sets.
 * Only sets with at least `goal.reps` reps count. The trend is a least-squares line through each
 * session's best qualifying weight; it needs 2+ sessions over 7+ days to say anything.
 */
export function goalProgress(goal: StrengthGoal, sets: PRSet[], now = Date.now()) {
  const ok = sets.filter((s) => s.exercise_id === goal.exercise_id && s.reps >= goal.reps && s.weight_kg > 0);
  const best = ok.reduce((m, s) => Math.max(m, s.weight_kg), 0);
  const hit = ok.filter((s) => s.weight_kg >= goal.target_kg).sort((a, b) => a.start_time - b.start_time)[0];
  const achievedAt = goal.achieved_at ?? hit?.start_time ?? null;

  const pts = sessionBests(sets, goal.exercise_id, goal.reps);
  let perWeek: number | null = null;
  if (pts.length >= 2 && pts[pts.length - 1].t - pts[0].t >= 7 * DAY) {
    const xs = pts.map((p) => p.t / (7 * DAY)), ys = pts.map((p) => p.w);
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
    let num = 0, den = 0;
    for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
    perWeek = den ? num / den : null;
  }
  const remaining = Math.max(0, goal.target_kg - best);
  const etaDays = achievedAt ? 0 : perWeek && perWeek > 0 ? (remaining / perWeek) * 7 : null;
  const daysLeft = goal.deadline ? (goal.deadline - now) / DAY : null;
  const status: 'done' | 'on-track' | 'behind' | 'overdue' | 'unknown' =
    achievedAt ? 'done'
    : daysLeft != null && daysLeft < 0 ? 'overdue'
    : etaDays == null ? 'unknown'
    : daysLeft == null || etaDays <= daysLeft ? 'on-track' : 'behind';
  return { best, pct: goal.target_kg > 0 ? Math.min(1, best / goal.target_kg) : 0, achievedAt, perWeek, etaDays, daysLeft, status, remaining };
}
