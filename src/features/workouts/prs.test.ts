import assert from 'node:assert/strict';
import { bestsByExercise, newPRs, type PRSet } from './prs.ts';

const s = (exercise_id: string, workout_id: string, start_time: number, weight_kg: number, reps: number): PRSet =>
  ({ exercise_id, workout_id, start_time, weight_kg, reps });

const sets: PRSet[] = [
  s('bench', 'w1', 1, 50, 10), s('bench', 'w1', 1, 55, 8),
  s('calf', 'w1', 1, 0, 15),
  s('bench', 'w2', 2, 55, 10),               // same weight, more reps -> est. max PR
  s('calf', 'w2', 2, 0, 20),                 // bodyweight -> reps PR
  s('squat', 'w2', 2, 40, 10),               // first time -> no PR
  s('bench', 'w3', 3, 60, 5), s('calf', 'w3', 3, 0, 18), // heavier -> heaviest PR; calf no PR
];

const b = bestsByExercise(sets).get('bench')!;
assert.equal(b.heaviest!.weight_kg, 60);
assert.equal(b.sessions, 3);
assert.equal(bestsByExercise(sets).get('calf')!.heaviest, null, 'bodyweight has no heaviest');

const w2 = newPRs(sets, 'w2');
assert.deepEqual(w2.map((p) => `${p.exercise_id}:${p.kind}`).sort(), ['bench:max', 'calf:reps']);
const w3 = newPRs(sets, 'w3');
assert.deepEqual(w3.map((p) => `${p.exercise_id}:${p.kind}`), ['bench:heaviest']);
assert.equal(w3[0].previous, 55);
assert.deepEqual(newPRs(sets, 'w1'), [], 'first workout sets no PRs');

console.log('prs.test: all passed', { w2: w2.length, w3: w3.length });
