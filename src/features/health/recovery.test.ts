// Run: node src/features/health/recovery.test.ts
import assert from 'node:assert/strict';
import { readiness, summarizeSleep, unionMinutes } from './recovery.ts';

const H = 3_600_000;
// overlapping ring + phone samples count once
assert.equal(unionMinutes([{ start: 0, end: 2 * H }, { start: H, end: 3 * H }, { start: 5 * H, end: 6 * H }]), 240);
const night = summarizeSleep([
  { start: 0, end: 8 * H, value: 0 },            // in bed (not sleep)
  { start: 0.5 * H, end: 3 * H, value: 3 },      // core
  { start: 3 * H, end: 4.5 * H, value: 4 },      // deep
  { start: 4.5 * H, end: 6 * H, value: 5 },      // REM
  { start: 6 * H, end: 6.25 * H, value: 2 },     // awake
  { start: 6.25 * H, end: 7.5 * H, value: 3 },
]);
assert.equal(night.asleepMin, 7 * 60 - 15);
assert.equal(night.deepMin, 90);
assert.equal(night.remMin, 90);
assert.equal(night.awakeMin, 15);
assert.equal(night.hasStages, true);

const base = Array.from({ length: 7 }, () => ({ sleepMin: 420, rhr: 60, hrv: 50 }));
assert.equal(readiness({ sleepMin: 420, rhr: 60, hrv: 50 }, base.slice(0, 3)), null, 'needs 4+ days of baseline');
const normal = readiness({ sleepMin: 420, rhr: 60, hrv: 50 }, base)!;
assert.equal(normal.level, 'normal');
const tired = readiness({ sleepMin: 300, rhr: 67, hrv: 38 }, base)!;
assert.equal(tired.level, 'easy');
assert.ok(tired.why.some((w) => w.includes('HRV')) && tired.why.some((w) => w.includes('resting')) && tired.why.some((w) => w.includes('sleep')));
const fresh = readiness({ sleepMin: 480, rhr: 56, hrv: 58 }, base)!;
assert.equal(fresh.level, 'push');
console.log('recovery.test: all passed', { normal: normal.score, tired: tired.score, fresh: fresh.score });
