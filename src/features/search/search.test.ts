// Run: node src/features/search/search.test.ts — builds every group's SQL and runs it on the real schema.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { KINDS, amountOf, buildQuery, escapeLike, hrefFor, pushRecent, terms, type Row } from './query.ts';
import { SCHEMA_V1 } from '../../database/schema/schema.ts';
import { SCHEMA_TASKS, SCHEMA_TASK_NOTES } from '../../database/schema/tasks.ts';
import { SCHEMA_MONEY } from '../../database/schema/money.ts';
import { SCHEMA_HABITS } from '../../database/schema/habits.ts';
import { SCHEMA_ATTENDANCE } from '../../database/schema/attendance.ts';

// pure helpers
assert.deepEqual(terms('  Gym  Bag '), ['gym', 'bag']);
assert.deepEqual(terms('   '), []);
assert.equal(escapeLike('50%_a\\b'), '50\\%\\_a\\\\b');
assert.equal(amountOf('₹1,299.50'), 129950);
assert.equal(amountOf('250'), 25000);
assert.equal(amountOf('swiggy'), null);
assert.equal(buildQuery('task', '  ', 5), null);
assert.equal(hrefFor('task', 'a b'), '/tasks/a%20b');
assert.equal(hrefFor('note', 'n1'), '/tasks/note/n1');
assert.equal(hrefFor('money', 'x'), '/money/add?id=x');
assert.deepEqual(pushRecent(['Gym', 'rent'], 'gym'), ['gym', 'rent']);
assert.deepEqual(pushRecent(['a'], '  '), ['a']);
assert.equal(pushRecent(Array.from({ length: 8 }, (_, i) => `q${i}`), 'new').length, 8);

// every group's SQL runs on the real schema
const db = new DatabaseSync(':memory:');
db.exec(SCHEMA_V1 + SCHEMA_TASKS + SCHEMA_TASK_NOTES + SCHEMA_MONEY + SCHEMA_HABITS + SCHEMA_ATTENDANCE);
db.exec('CREATE TABLE docs (id TEXT PRIMARY KEY, title TEXT NOT NULL, file TEXT NOT NULL, kind TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)');
const run = (kind: (typeof KINDS)[number], q: string, limit = 5, offset = 0) => {
  const b = buildQuery(kind, q, limit, offset)!;
  return db.prepare(b.sql).all(...b.params) as unknown as Row[];
};
for (const k of KINDS) assert.deepEqual(run(k, 'nothing'), [], k);

// ranking: exact > prefix > word start > anywhere; finished tasks after open ones on ties
const task = (id: string, title: string, done: number | null = null, notes: string | null = null) =>
  db.prepare('INSERT INTO task_items (id, title, notes, done_at, created_at, updated_at) VALUES (?,?,?,?,1,1)').run(id, title, notes, done);
task('t1', 'Buy gym bag');
task('t2', 'gym');
task('t3', 'Gymkhana fees');
task('t4', 'Pay regym invoice');
task('t5', 'Gym', 5);
task('t6', 'Call mom', null, 'about the gym');
assert.deepEqual(run('task', 'GYM', 10).map((r) => r.id), ['t2', 't5', 't3', 't1', 't4', 't6']);
assert.equal(run('task', 'gym', 2)[0].total, 6, 'total counts every match, not the page');
assert.deepEqual(run('task', 'gym', 2, 2).map((r) => r.id), ['t3', 't1'], 'offset pages');
assert.deepEqual(run('task', 'bag gym').map((r) => r.id), ['t1'], 'all words must match');
assert.equal(run('task', 'gym', 10).find((r) => r.id === 't5')?.meta, 'Done');

// notes: title or body; untitled ones show their first line
db.exec("INSERT INTO task_notes (id, title, body, created_at, updated_at) VALUES ('n1', '', 'Gym plan\nlegs', 1, 1), ('n2', 'Ideas', 'new gym', 1, 2)");
assert.deepEqual(run('note', 'gym').map((r) => [r.id, r.title]), [['n1', 'Gym plan'], ['n2', 'Ideas']]);

// LIKE wildcards are literal
task('t7', '100% done');
assert.deepEqual(run('task', '100%').map((r) => r.id), ['t7']);
assert.deepEqual(run('task', '_').map((r) => r.id), []);

// money: merchant, note, category name or exact amount
const tx = (id: string, amount: number, merchant: string | null, note: string | null, cat: string | null, at: number) =>
  db.prepare("INSERT INTO money_txns (id, kind, amount_paise, category_id, merchant, note, day, at, created_at, updated_at) VALUES (?,'expense',?,?,?,?,'2026-12-10',?,1,1)")
    .run(id, amount, cat, merchant, note, at);
const catId = (db.prepare("SELECT id, name FROM money_categories WHERE kind = 'expense' LIMIT 1").get() as { id: string; name: string });
tx('m1', 25000, 'Swiggy', null, null, 2);
tx('m2', 9900, null, 'swiggy one', null, 3);
tx('m3', 50000, null, null, catId.id, 1);
assert.deepEqual(run('money', 'swiggy').map((r) => r.id), ['m1', 'm2']);
assert.equal(run('money', 'swiggy')[0].amount, 25000);
assert.deepEqual(run('money', '250').map((r) => r.id), ['m1'], 'amount match');
assert.deepEqual(run('money', catId.name).map((r) => r.title), [catId.name], 'category name is the fallback title');

// foods: one row per food with the last day it was logged
db.exec("INSERT INTO foods (id, name, kcal, protein, carbs, fat, source, created_at, updated_at) VALUES ('f1','Paneer tikka',1,1,1,1,'t',1,1)");
db.exec("INSERT INTO food_logs (id, food_id, meal, grams, day, logged_at) VALUES ('l1','f1','lunch',100,'2026-12-01',1),('l2','f1','dinner',100,'2026-12-09',2)");
const f = run('food', 'paneer');
assert.equal(f.length, 1);
assert.equal(f[0].day, '2026-12-09');
assert.equal(f[0].meta, '2×');

// workouts: only completed ones
db.exec("INSERT INTO workouts (id, name, status, start_time, created_at, updated_at) VALUES ('w1','Push day','completed',0,1,1),('w2','Push day','active',0,1,1)");
assert.deepEqual(run('workout', 'push').map((r) => r.id), ['w1']);

console.log('search tests passed');
