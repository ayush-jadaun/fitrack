// Run: node src/features/profile/weightGoal.test.ts
import assert from 'node:assert/strict';
import { weightGoalStatus } from './weightGoal.ts';

const DAY = 86_400_000;
const start = Date.UTC(2026, 11, 8), end = Date.UTC(2027, 2, 8); // 90 days
const g = { startKg: 81.5, startAt: start, targetKg: 71.5, targetAt: end };

const s0 = weightGoalStatus(g, 81.5, start);
assert.equal(s0.status, 'on-track');
assert.equal(s0.toGo, 10);
assert.ok(Math.abs(s0.perWeek! - 10 / (90 / 7)) < 1e-9);
assert.ok(s0.deficitPerDay! > 800 && s0.deficitPerDay! < 900, `deficit ${s0.deficitPerDay}`);
assert.equal(s0.fast, false); // 0.78 kg/wk < 0.815 (1 % of 81.5)

// halfway in time: expected 76.5; 77.5 is behind, 76.8 on track, 71 done
const mid = start + 45 * DAY;
assert.equal(weightGoalStatus(g, 77.5, mid).status, 'behind');
assert.equal(weightGoalStatus(g, 76.8, mid).status, 'on-track');
assert.equal(weightGoalStatus(g, 71, mid).status, 'done');
assert.equal(weightGoalStatus(g, 76.5, mid).pct, 0.5);
assert.equal(weightGoalStatus(g, 75, end + DAY).status, 'missed');
console.log('weightGoal.test: all passed', { perWeek: s0.perWeek!.toFixed(2), deficit: Math.round(s0.deficitPerDay!) });
