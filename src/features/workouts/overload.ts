// Double-progression hint for the next session. Pure, no RN imports (runs under node tests).

export type LastSet = { weight_kg: number; reps: number };
export type Hint = { lastKg: number; lastReps: number; kg: number; reps: number; label: string };

const KG_PER_LB = 0.45359237;

/** Smallest sensible jump, in the user's display unit. */
export function increment(equipment: string, unit: 'kg' | 'lb') {
  if (unit === 'lb') return 5;
  return equipment === 'Dumbbell' ? 2 : 2.5;
}

const fmt = (n: number) => `${Math.round(n * 100) / 100}`;

/**
 * `last` = last session's completed working sets. `topReps` = top of the rep target (routine plan),
 * or null when there is no plan, in which case the top set's own reps are the target.
 * All sets reached the top -> add one increment at the same reps; otherwise same weight, +1 rep.
 * Bodyweight with no added load is reps only.
 */
export function overloadHint(last: LastSet[], o: { equipment: string; unit: 'kg' | 'lb'; topReps: number | null }): Hint | null {
  const sets = last.filter((s) => s.reps > 0);
  if (!sets.length) return null;
  const top = sets.reduce((a, b) => (b.weight_kg > a.weight_kg || (b.weight_kg === a.weight_kg && b.reps > a.reps) ? b : a));
  const toUnit = (kg: number) => (o.unit === 'kg' ? kg : kg / KG_PER_LB);
  const toKg = (v: number) => (o.unit === 'kg' ? v : v * KG_PER_LB);

  if (top.weight_kg <= 0) {
    // bodyweight (or unloaded): just one more rep
    return { lastKg: 0, lastReps: top.reps, kg: 0, reps: top.reps + 1, label: `Last ${top.reps} reps → try ${top.reps + 1}` };
  }
  const target = o.topReps ?? top.reps;
  const hitTop = sets.every((s) => s.reps >= target);
  const inc = increment(o.equipment, o.unit);
  const lastShown = toUnit(top.weight_kg);
  // snap to the plate grid so 61.2 kg doesn't become 63.7 kg
  const next = hitTop ? Math.round(lastShown / inc) * inc + inc : lastShown;
  const reps = hitTop ? top.reps : top.reps + 1;
  const kg = hitTop ? toKg(next) : top.weight_kg;
  return {
    lastKg: top.weight_kg, lastReps: top.reps, kg, reps,
    label: `Last ${fmt(lastShown)} ${o.unit} × ${top.reps} → try ${fmt(next)} ${o.unit} × ${reps}`,
  };
}
