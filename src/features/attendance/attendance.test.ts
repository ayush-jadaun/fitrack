// Run: node src/features/attendance/attendance.test.ts
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { addDays, canSkip, classesBetween, planSkipDay, skipDay, skipVerdict, dowOf, isClassDay, needToAttend, pct, remainingClasses, semesterSkips, skipLine, standing } from './calc.ts';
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

// skip-a-day planner
{
  // 30/40 = 75%; one class on the day -> 30/41 = 73.2% (below). 33/40 -> 33/41 = 80.5% (ok)
  const r = skipDay([
    { id: 'a', name: 'DBMS Lab', min_pct: 75, attended: 30, total: 40, upcoming: 0, onDay: 1 },
    { id: 'b', name: 'OS', min_pct: 75, attended: 33, total: 40, upcoming: 0, onDay: 1 },
    { id: 'c', name: 'Maths', min_pct: 75, attended: 10, total: 10, upcoming: 0, onDay: 0 }, // no class that day
  ]);
  assert.equal(r.rows.length, 2);
  assert.equal(r.safe, false);
  assert.deepEqual(r.below.map((x) => x.id), ['a']);
  assert.equal(Math.round(r.rows[1].after * 10), 805);
  assert.equal(skipVerdict('Friday', r), 'Skipping Friday drops DBMS Lab below 75%');
  // attending the 4 classes before the day: 34/44 -> 34/45 = 75.6% (ok)
  const later = skipDay([{ id: 'a', name: 'DBMS Lab', min_pct: 75, attended: 30, total: 40, upcoming: 4, onDay: 1 }]);
  assert.equal(later.safe, true);
  assert.equal(skipVerdict('Friday', later), 'Safe to skip Friday');
  assert.equal(skipVerdict('Sunday', skipDay([])), 'No classes on Sunday');
  // already below: "keeps"; a lab with 2 slots that day counts both
  const low = skipDay([{ id: 'x', name: 'CN', min_pct: 75, attended: 5, total: 10, upcoming: 0, onDay: 2 }]);
  assert.equal(low.rows[0].after, (5 / 12) * 100);
  assert.equal(skipVerdict('Mon', low), 'Skipping Mon keeps CN below 75%');
  // no history yet: 0/0 -> 0/1
  assert.equal(skipDay([{ id: 'n', name: 'New', min_pct: 75, attended: 0, total: 0, upcoming: 0, onDay: 1 }]).safe, false);

  // planSkipDay: Mon 14 Dec (today) -> Fri 18 Dec, slots Mon+Wed for s1, Fri x2 for s2
  const slots = [
    { id: 'm', subject_id: 's1', dow: 1, start: '09:00', end_time: '10:00' },
    { id: 'w', subject_id: 's1', dow: 3, start: '09:00', end_time: '10:00' },
    { id: 'f1', subject_id: 's2', dow: 5, start: '11:00', end_time: '12:00' },
    { id: 'f2', subject_id: 's2', dow: 5, start: '12:00', end_time: '13:00' },
  ];
  assert.deepEqual([...classesBetween(slots, '2026-12-14', '2026-12-18', [], { start_day: null, end_day: null })], [['s1', 2]]);
  const stats = [{ id: 's1', name: 'OS', min_pct: 75, attended: 6, total: 8 }, { id: 's2', name: 'DBMS Lab', min_pct: 75, attended: 7, total: 8 }];
  const sem = { start_day: null, end_day: null };
  // Monday already marked present -> only Wednesday is upcoming for s1; Friday: s2 misses both labs 7/10 = 70%
  const fri = planSkipDay('2026-12-18', '2026-12-14', { stats, slots, holidays: [], sem, records: [{ subject_id: 's1', slot_id: 'm', day: '2026-12-14', status: 'present' }] });
  assert.equal(fri.off, null);
  assert.deepEqual(fri.classes.map((c) => c.id), ['f1', 'f2']);
  assert.equal(fri.rows.length, 1);
  assert.equal(fri.rows[0].after, 70);
  assert.equal(fri.safe, false);
  // Wednesday: s1 upcoming 0 (Monday marked) -> 6/9 = 66.7% (already counted 6/8 = 75%)
  const wed = planSkipDay('2026-12-16', '2026-12-14', { stats, slots, holidays: [], sem, records: [{ subject_id: 's1', slot_id: 'm', day: '2026-12-14', status: 'present' }] });
  assert.equal(wed.rows[0].upcoming, 0);
  assert.equal(wed.rows[0].before, 75);
  // Monday unmarked counts as attended before Wednesday: 7/9 -> 7/10 = 70%
  const wed2 = planSkipDay('2026-12-16', '2026-12-14', { stats, slots, holidays: [], sem, records: [] });
  assert.equal(wed2.rows[0].upcoming, 1);
  assert.equal(wed2.rows[0].after, 70);
  // holiday / outside the semester / a cancelled class is not missed
  assert.equal(planSkipDay('2026-12-18', '2026-12-14', { stats, slots, holidays: [{ from_day: '2026-12-18', to_day: '2026-12-18' }], sem, records: [] }).off, 'holiday');
  assert.equal(planSkipDay('2026-12-18', '2026-12-14', { stats, slots, holidays: [], sem: { start_day: null, end_day: '2026-12-17' }, records: [] }).off, 'outside');
  const canc = planSkipDay('2026-12-18', '2026-12-14', { stats, slots, holidays: [], sem, records: [{ subject_id: 's2', slot_id: 'f1', day: '2026-12-18', status: 'cancelled' }] });
  assert.equal(canc.rows[0].onDay, 1);
}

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
