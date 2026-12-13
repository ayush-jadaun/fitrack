// Run: node src/features/today/review.test.ts
import assert from 'node:assert/strict';
import { dayStartMs, diffLabel, pctChange, reviewWeek, shift, showReview } from './review.ts';

// 2026-12-13 is a Sunday
assert.deepEqual(reviewWeek('2026-12-13'), { key: '2026-12-07', start: '2026-12-07', end: '2026-12-13', prevStart: '2026-11-30', prevEnd: '2026-12-06' });
// Monday reviews the same week (ended yesterday) under the same key, so a Sunday dismissal carries over
assert.deepEqual(reviewWeek('2026-12-14'), reviewWeek('2026-12-13'));
for (const d of ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']) assert.equal(reviewWeek(d), null, d);
// across a year boundary
assert.deepEqual(reviewWeek('2027-01-03'), { key: '2026-12-28', start: '2026-12-28', end: '2027-01-03', prevStart: '2026-12-21', prevEnd: '2026-12-27' });

assert.equal(showReview('2026-12-13', null), true);
assert.equal(showReview('2026-12-14', '2026-12-07'), false, 'dismissed');
assert.equal(showReview('2026-12-14', '2026-11-30'), true, 'an older dismissal does not hide a new week');
assert.equal(showReview('2026-12-10', null), false);

assert.equal(shift('2026-03-01', -1), '2026-02-28');
assert.equal(dayStartMs('2026-12-14') - dayStartMs('2026-12-13'), 86_400_000);

assert.equal(diffLabel(4, 2), '+2');
assert.equal(diffLabel(1, 3), '−2');
assert.equal(diffLabel(2, 2), 'same');
assert.equal(pctChange(150, 100), 50);
assert.equal(pctChange(80, 100), -20);
assert.equal(pctChange(5, 0), null);

console.log('review tests passed');
