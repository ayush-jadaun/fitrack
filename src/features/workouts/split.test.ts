// Run: node src/features/workouts/split.test.ts
import assert from 'node:assert/strict';
import { PPL_WEEK, reviewWorkout, buildReviews, rateWeek, TEMPLATES, type RevEx } from './split.ts';
import { muscleLoad } from './muscles.ts';
import { readFileSync } from 'node:fs';

// every template exercise exists in the seed library
const seed = readFileSync(new URL('../../database/schema/seed.ts', import.meta.url), 'utf8') + readFileSync(new URL('../../database/migrations/index.ts', import.meta.url), 'utf8');
for (const t of Object.values(TEMPLATES).flat()) assert.ok(seed.includes(`'${t.name}'`), `seed has ${t.name}`);

// every muscle group trained twice a week
const days = PPL_WEEK.filter(Boolean);
assert.equal(days.length, 6);
for (const d of ['Push', 'Pull', 'Legs']) assert.equal(days.filter((x) => x === d).length, 2);

// Monday's real leg day: 9 sets, no hamstrings, one 3-rep set
const ex = (id: string, p: string, sets: [number, number][], prevBest: number | null = null): RevEx =>
  ({ id, name: id, primary_muscles: p, secondary_muscles: '', sets: sets.map(([kg, reps]) => ({ kg, reps })), prevBest });
const mon = [
  ex('Leg Press', 'Quads, Glutes', [[50, 12], [50, 12]]), ex('Squat', 'Quads, Glutes', [[10, 12], [10, 12]]),
  ex('Adduction', 'Inner thigh (adductors)', [[25, 20], [35, 16]]), ex('Abduction', 'Glute medius', [[35, 3]]),
  ex('Calf', 'Calves', [[0, 20], [0, 20]]),
];
const r = reviewWorkout(mon);
assert.equal(r.type, 'Legs');
assert.deepEqual(r.missing, ['hamstrings', 'abs']);
assert.ok(r.score > 45 && r.score < 60, `score ${r.score}`);
assert.ok(r.fix.some((f) => f.startsWith('No hamstrings')));
assert.ok(r.fix.some((f) => f.includes('3 reps is too few')));
assert.equal(r.perMuscle.quads.perWeek, 4);

// progress note + perfect-ish session
const full = reviewWorkout([
  ex('LP', 'Quads, Glutes', [[60, 12], [60, 12], [60, 10]], 50), ex('LC', 'Hamstrings', [[30, 12], [30, 12], [30, 12]]),
  ex('AD', 'Inner thigh (adductors)', [[30, 15], [30, 15], [30, 15]]), ex('CR', 'Calves', [[20, 15], [20, 15], [20, 15]]),
  ex('CC', 'Abs', [[20, 15], [20, 15], [20, 15]]), ex('LE', 'Quads', [[30, 12], [30, 12]]),
]);
assert.ok(full.score >= 90, `full ${full.score}`);
assert.ok(full.good.some((g) => g.includes('up 10 kg')));

// grouping into workouts, prevBest from older sessions
const sets = [
  { exercise_id: 'lp', workout_id: 'a', start_time: 1, weight_kg: 40, reps: 10 },
  { exercise_id: 'lp', workout_id: 'b', start_time: 9, weight_kg: 50, reps: 10 },
];
const rv = buildReviews(sets, [{ id: 'lp', name: 'Leg Press', primary_muscles: 'Quads', secondary_muscles: '' }], 5);
assert.equal(rv.length, 1);
assert.ok(rv[0].good.some((g) => g.includes('up 10 kg')));

// week rating
const empty = muscleLoad([], [], 1, 1);
assert.equal(rateWeek([], empty, 6).score, 0);
console.log('split.test: all passed', { monday: r.score, full: full.score });
