// Run: node src/features/attendance/attendance.test.ts
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { addDays, canSkip, dowOf, isClassDay, needToAttend, pct, remainingClasses, semesterSkips, skipLine, standing } from './calc.ts';
import { SCHEMA_V1 } from '../../database/schema/schema.ts';
import { SCHEMA_V2, syncTriggers } from '../../database/schema/sync.ts';
import { SCHEMA_ATTENDANCE, SYNCED_ATTENDANCE } from '../../database/schema/attendance.ts';

// percentages and the 75% rule
assert.equal(pct(3, 4), 75);
assert.equal(pct(0, 0), null);
assert.equal(canSkip(30, 36, 75), 4); // 30/40 = 75%
assert.equal(canSkip(30, 40, 75), 0);
assert.equal(canSkip(20, 30, 75), 0);
assert.equal(needToAttend(20, 30, 75), 10); // 30/40 = 75%
assert.equal(needToAttend(30, 36, 75), 0);
assert.equal(standing(0, 0, 75), 'none');
assert.equal(standing(20, 30, 75), 'risk');
assert.equal(standing(30, 40, 75), 'edge');
assert.equal(standing(30, 36, 75), 'safe');

assert.equal(skipLine({ pct: 60, standing: 'risk', skip: 0, need: 4, semSkip: 0 }), 'Attend the next 4');
assert.equal(skipLine({ pct: 83, standing: 'safe', skip: 3, need: 0, semSkip: 5 }), 'Can skip 3 · 5 left this sem');
assert.equal(skipLine({ pct: 75, standing: 'edge', skip: 0, need: 0, semSkip: null }), 'No skips left');

// calendar
assert.equal(addDays('2026-12-31', 1), '2027-01-01');
assert.equal(dowOf('2026-12-14'), 1); // Monday
const holidays = [{ from_day: '2026-12-25', to_day: '2026-12-26' }];
// Mon + Fri slots, Mon 14 Dec → Sun 27 Dec: Mondays 14, 21; Fridays 18, 25 (holiday) → 3
assert.equal(remainingClasses([1, 5], '2026-12-14', '2026-12-27', holidays), 3);
assert.equal(remainingClasses([1, 1], '2026-12-14', '2026-12-14', []), 2); // two lectures on one day
assert.equal(remainingClasses([], '2026-12-14', '2027-01-14', []), 0);
// 30/36 now, 10 classes left at 75%: (40 - k)/46 >= .75 → k <= 5.5 → 5
assert.equal(semesterSkips(30, 36, 10, 75), 5);
assert.equal(semesterSkips(20, 30, 4, 75), 0); // can't recover enough: no skips
assert.equal(isClassDay('2026-12-25', [5], holidays), false);
assert.equal(isClassDay('2026-12-18', [5], holidays, { start_day: '2026-12-01', end_day: '2026-12-31' }), true);
assert.equal(isClassDay('2027-01-01', [5], [], { start_day: null, end_day: '2026-12-31' }), false);

// schema applies cleanly with sync triggers; cascade + unique slot/day
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
db.exec(SCHEMA_V1);
db.exec(SCHEMA_V2);
db.exec(SCHEMA_ATTENDANCE + '\n' + syncTriggers(SYNCED_ATTENDANCE));
db.exec("INSERT INTO sync_state VALUES ('enabled','1')");
db.exec("INSERT INTO att_subjects (id, name, kind, created_at, updated_at) VALUES ('s1','OS','lecture',1,1)");
db.exec("INSERT INTO att_slots (id, subject_id, dow, start, end_time, created_at, updated_at) VALUES ('t1','s1',1,'09:00','10:00',1,1)");
db.exec("INSERT INTO att_records (id, subject_id, slot_id, day, status, created_at, updated_at) VALUES ('r1','s1','t1','2026-12-14','present',1,1)");
assert.throws(() => db.exec("INSERT INTO att_records (id, subject_id, slot_id, day, status, created_at, updated_at) VALUES ('r2','s1','t1','2026-12-14','absent',1,1)"));
db.exec("INSERT INTO att_records (id, subject_id, slot_id, day, status, created_at, updated_at) VALUES ('x1','s1',NULL,'2026-12-14','present',1,1)");
db.exec("INSERT INTO att_records (id, subject_id, slot_id, day, status, created_at, updated_at) VALUES ('x2','s1',NULL,'2026-12-14','present',1,1)"); // two extras OK
assert.ok((db.prepare("SELECT COUNT(*) AS n FROM sync_changes WHERE tbl LIKE 'att_%'").get() as { n: number }).n >= 5, 'changes tracked');
db.exec("DELETE FROM att_subjects WHERE id = 's1'");
assert.equal((db.prepare('SELECT COUNT(*) AS n FROM att_records').get() as { n: number }).n, 0, 'cascade');
console.log('attendance.test: all passed');
