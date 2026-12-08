import assert from 'node:assert/strict';
import { fmtSpan, goalProgress, type StrengthGoal } from './goals.ts';
import type { PRSet } from './prs.ts';

const W = 7 * 86_400_000;
const set = (w: string, t: number, kg: number, reps: number): PRSet => ({ exercise_id: 'cp', workout_id: w, start_time: t, weight_kg: kg, reps });
const sets = [set('a', 0, 20, 10), set('a', 0, 22.5, 6), set('b', W, 22.5, 10), set('c', 2 * W, 25, 10)];
const goal: StrengthGoal = { id: 'g', exercise_id: 'cp', target_kg: 30, reps: 8, deadline: 6 * W, achieved_at: null };

const p = goalProgress(goal, sets, 2 * W);
assert.equal(p.best, 25, '22.5 x 6 does not qualify for an 8-rep goal; best qualifying is 25');
assert.ok(Math.abs(p.perWeek! - 2.5) < 1e-9, `trend ${p.perWeek}`);       // 20 -> 22.5 -> 25 over 2 weeks
assert.ok(Math.abs(p.etaDays! - 14) < 1e-9, `eta ${p.etaDays}`);           // 5 kg left at 2.5 kg/week
assert.equal(p.status, 'on-track');                                          // 14 days needed, 28 left
assert.equal(goalProgress({ ...goal, deadline: 2 * W + 7 * 86_400_000 }, sets, 2 * W).status, 'behind');
assert.equal(goalProgress({ ...goal, deadline: W }, sets, 2 * W).status, 'overdue');

const hit = goalProgress({ ...goal, target_kg: 25 }, sets, 3 * W);
assert.equal(hit.status, 'done');
assert.equal(hit.achievedAt, 2 * W, 'achieved at the first workout that reached it');
assert.equal(goalProgress(goal, [set('a', 0, 20, 10)], W).status, 'unknown', 'one session: no trend yet');

assert.equal(fmtSpan(3), '3 days');
assert.equal(fmtSpan(35), '5 weeks');
assert.equal(fmtSpan(91), '3 months');
console.log('goals.test: all passed', { eta: p.etaDays, best: p.best });
