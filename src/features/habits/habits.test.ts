// Run: node src/features/habits/habits.test.ts
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { FROZEN, addDays, bestStreak, canFreeze, completionRate, currentStreak, freezesLeft, isDue, streakNudge, todayState, weekOf, type HabitDef } from './logic.ts';
import { SCHEMA_HABITS, SYNCED_HABITS } from '../../database/schema/habits.ts';
import { syncTriggers } from '../../database/schema/sync.ts';

const T = '2026-12-10'; // a Thursday
const logs = (o: Record<string, number>) => new Map(Object.entries(o));
const h = (p: Partial<HabitDef>): HabitDef => ({ kind: 'yesno', target: 1, days: '0123456', start_day: '2026-11-01', ...p });

// calendar helpers
assert.equal(weekOf(T), '2026-12-07'); // Monday
assert.equal(addDays('2026-12-31', 1), '2027-01-01');

// yes/no daily: unfinished today doesn't break the streak; a missed day does
const daily = h({});
const d3 = logs({ '2026-12-07': 1, '2026-12-08': 1, '2026-12-09': 1 });
assert.equal(currentStreak(daily, d3, T), 3);
assert.equal(currentStreak(daily, new Map([...d3, [T, 1]]), T), 4);
assert.equal(currentStreak(daily, logs({ '2026-12-07': 1, '2026-12-09': 1 }), T), 1);
assert.equal(bestStreak(daily, logs({ '2026-12-01': 1, '2026-12-02': 1, '2026-12-03': 1, '2026-12-05': 1 }), T), 3);

// scheduled weekdays: Mon/Wed/Fri only — Tue/Thu skipped, not broken
const mwf = h({ days: '135' });
assert.equal(isDue(mwf, T), false);
assert.equal(currentStreak(mwf, logs({ '2026-12-04': 1, '2026-12-07': 1, '2026-12-09': 1 }), T), 3);

// counted: needs target per day
const water = h({ kind: 'count', target: 8 });
assert.equal(currentStreak(water, logs({ '2026-12-09': 8, '2026-12-08': 5 }), T), 1);
assert.deepEqual(todayState(water, logs({ [T]: 3 }), T).progress, '3/8');

// quit: clean days since last slip (start day counts as day 1)
const junk = h({ kind: 'quit', start_day: '2026-12-01' });
assert.equal(currentStreak(junk, new Map(), T), 10);
assert.equal(currentStreak(junk, logs({ '2026-12-06': 1 }), T), 4);
assert.equal(currentStreak(junk, logs({ [T]: 2 }), T), 0);
assert.equal(bestStreak(junk, logs({ '2026-12-06': 1 }), T), 5);

// X times a week
const run3 = h({ kind: 'weekly', target: 3, start_day: '2026-11-16' });
const wk = logs({ '2026-11-17': 1, '2026-11-19': 1, '2026-11-21': 1, '2026-11-24': 1, '2026-11-26': 1, '2026-11-28': 1, '2026-12-08': 1 });
assert.equal(currentStreak(run3, wk, T), 0); // this week 1/3 (still open, not counted), week of 30 Nov missed
const wk2 = new Map([...wk, ['2026-12-01', 1], ['2026-12-02', 1], ['2026-12-04', 1]]);
assert.equal(currentStreak(run3, wk2, T), 3); // weeks of 16, 23, 30 Nov met; open week doesn't break it
assert.equal(bestStreak(run3, wk2, T), 3);
assert.equal(todayState(run3, wk, T).progress, '1/3 this week');

// completion rate over the window (today excluded until done)
assert.equal(completionRate(daily, d3, T, 3), 1);
assert.equal(completionRate(daily, logs({ '2026-12-09': 1 }), T, 3), 0.5);

// schema smoke test: tables, cascade delete, sync triggers
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
db.exec('CREATE TABLE sync_changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, at INTEGER NOT NULL); CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT);');
db.exec(SCHEMA_HABITS + '\n' + syncTriggers(SYNCED_HABITS));
db.exec("INSERT INTO sync_state VALUES ('enabled','1')");
db.prepare("INSERT INTO habit_habits (id, name, kind, start_day, created_at, updated_at) VALUES ('h1','Read','yesno',?,1,1)").run(T);
db.prepare("INSERT INTO habit_logs (id, habit_id, day, value, created_at, updated_at) VALUES ('h1:' || ?, 'h1', ?, 1, 1, 1)").run(T, T);
assert.throws(() => db.exec("INSERT INTO habit_habits (id, name, kind, start_day, created_at, updated_at) VALUES ('h2','x','daily','2026-01-01',1,1)"), 'kind is checked');
db.exec("DELETE FROM habit_habits WHERE id = 'h1'");
assert.equal((db.prepare('SELECT COUNT(*) n FROM habit_logs').get() as { n: number }).n, 0, 'logs cascade');
assert.equal((db.prepare("SELECT COUNT(*) n FROM sync_changes WHERE tbl = 'habit_logs'").get() as { n: number }).n, 2, 'log insert + cascade delete tracked');


// freeze: a frozen missed day keeps the streak (not counted), one per Mon–Sun week, daily/counted only
{
  const fz = logs({ '2026-12-06': 1, '2026-12-07': 1, '2026-12-08': FROZEN, '2026-12-09': 1 }); // Sun..Wed, Tue frozen
  assert.equal(currentStreak(daily, fz, T), 3, 'frozen Tue bridges Mon and Wed');
  assert.equal(currentStreak(daily, logs({ '2026-12-06': 1, '2026-12-07': 1, '2026-12-09': 1 }), T), 1, 'without it the streak broke');
  assert.equal(bestStreak(daily, fz, T), 3);
  assert.equal(completionRate(daily, logs({ '2026-12-09': 1, '2026-12-08': FROZEN }), T, 2), 1, 'frozen day not counted as missed');
  assert.equal(freezesLeft(fz, '2026-12-10'), 0, 'used this week');
  assert.equal(freezesLeft(fz, '2026-12-06'), 1, 'Sun 6th is last week');
  const miss = logs({ '2026-12-07': 1, '2026-12-09': 1 });
  assert.equal(canFreeze(daily, miss, '2026-12-08', T), true);
  assert.equal(canFreeze(daily, fz, '2026-12-07', T), false, 'done day');
  assert.equal(canFreeze(daily, logs({ '2026-12-08': FROZEN }), '2026-12-09', T), false, 'one per week');
  assert.equal(canFreeze(daily, miss, T, T), false, 'not today');
  assert.equal(canFreeze(h({ kind: 'quit' }), miss, '2026-12-08', T), false, 'quit habits have no freezes');
  assert.equal(canFreeze(h({ days: '135' }), miss, '2026-12-08', T), false, 'Tue not scheduled');
}

// 21:00 streak nudge
{
  const base = { kind: 'yesno' as const, done: false, due: true };
  assert.equal(streakNudge([{ ...base, name: 'Read', streak: 1 }]), null, 'streak of 1 is not worth a ping');
  assert.equal(streakNudge([{ ...base, name: 'Read', streak: 5, done: true }]), null, 'all done: nothing');
  assert.equal(streakNudge([{ ...base, kind: 'quit', name: 'No junk', streak: 9 }]), null);
  const n = streakNudge([{ ...base, name: 'Read', streak: 3 }, { ...base, name: 'Meditate', streak: 12 }, { ...base, name: 'Walk', streak: 0 }]);
  const all = `${n?.title} ${n?.body}`; // copy is picked at random; check it names the longest streak and the extra one
  assert.ok(all.includes('Meditate') && all.includes('12') && all.includes('+1 more streak'), all);
  assert.ok(!/\{\w+\}/.test(all), 'no unfilled placeholders');
}

console.log('habits.test: all passed');
