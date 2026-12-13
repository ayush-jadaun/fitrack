// Run: node src/features/tasks/tasks.test.ts
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_TASKS, SYNCED_TASKS } from '../../database/schema/tasks.ts';
import { syncTriggers } from '../../database/schema/sync.ts';
import { addDays, advanceRecurrence, boardColumns, compareTasks, dropInto, dueLabel, firstOccurrence, groupToday, groupUpcoming, nextOccurrence, parseQuickAdd, parseReminds, recurLabel, reminderAt } from './logic.ts';

// --- schema smoke test (with sync triggers) ---
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
db.exec('CREATE TABLE sync_changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, at INTEGER NOT NULL); CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT);');
db.exec(SCHEMA_TASKS + '\n' + syncTriggers(SYNCED_TASKS));
db.exec("INSERT INTO sync_state VALUES ('enabled','1')");
db.exec("INSERT INTO task_projects (id,name,created_at,updated_at) VALUES ('p','Home',1,1)");
db.exec("INSERT INTO task_items (id,project_id,title,priority,created_at,updated_at) VALUES ('t','p','Pay rent',1,1,1)");
db.exec("INSERT INTO task_subtasks (id,task_id,title,created_at,updated_at) VALUES ('s','t','transfer',1,1)");
assert.throws(() => db.exec("INSERT INTO task_items (id,title,priority,created_at,updated_at) VALUES ('x','bad',5,1,1)"), 'priority 1-4');
db.exec("DELETE FROM task_projects WHERE id = 'p'");
assert.equal((db.prepare("SELECT project_id FROM task_items WHERE id = 't'").get() as { project_id: null }).project_id, null, 'project delete keeps task');
db.exec("DELETE FROM task_items WHERE id = 't'");
assert.equal((db.prepare('SELECT COUNT(*) n FROM task_subtasks').get() as { n: number }).n, 0, 'subtasks cascade');
assert.ok((db.prepare('SELECT COUNT(*) n FROM sync_changes').get() as { n: number }).n >= 5, 'changes tracked');

// --- sorting / grouping ---
const T = (priority: number, due_day: string | null, due_time: string | null = null, done_at: number | null = null, created_at = 0) => ({ priority, due_day, due_time, done_at, created_at });
const today = '2026-12-11'; // Friday
assert.ok(compareTasks(T(1, null), T(2, '2026-12-01')) < 0, 'priority first');
assert.ok(compareTasks(T(2, '2026-12-10'), T(2, '2026-12-12')) < 0, 'then due');
assert.ok(compareTasks(T(2, today, '09:00'), T(2, today)) < 0, 'timed before untimed');
const g = groupToday([T(3, '2026-12-01'), T(1, today), T(2, today, null, 5), T(4, '2026-12-12')], today);
assert.equal(g.overdue.length, 1);
assert.equal(g.today.length, 1, 'done excluded');
const up = groupUpcoming([T(4, '2026-12-12'), T(1, '2026-12-12'), T(1, '2026-12-25')], today);
assert.equal(up.length, 7);
assert.deepEqual(up[0].tasks.map((t) => t.priority), [1, 4]);

// --- recurrence ---
assert.equal(nextOccurrence({ freq: 'daily' }, today), '2026-12-12');
assert.equal(nextOccurrence({ freq: 'weekdays' }, today), '2026-12-14', 'Fri → Mon');
assert.equal(nextOccurrence({ freq: 'weekly', days: [1, 4] }, '2026-12-14'), '2026-12-17', 'Mon → Thu');
assert.equal(nextOccurrence({ freq: 'weekly', days: [1, 4] }, '2026-12-17'), '2026-12-21', 'Thu → next Mon');
assert.equal(nextOccurrence({ freq: 'weekly', every: 2, days: [5] }, today), '2026-12-25');
assert.equal(nextOccurrence({ freq: 'monthly', day: 31 }, '2026-01-31'), '2026-02-28', 'clamped');
assert.equal(nextOccurrence({ freq: 'monthly', day: 1 }, '2026-12-01'), '2027-01-01');
assert.equal(nextOccurrence({ freq: 'yearly' }, '2026-03-05'), '2027-03-05');
assert.equal(advanceRecurrence({ freq: 'daily' }, '2026-12-05', today), '2026-12-12', 'skips missed days');
assert.equal(advanceRecurrence({ freq: 'monthly', day: 1 }, '2026-12-01', today), '2027-01-01');
assert.equal(firstOccurrence({ freq: 'weekly', days: [1] }, today), '2026-12-14');
assert.equal(firstOccurrence({ freq: 'monthly', day: 5 }, today), '2027-01-05');
assert.equal(recurLabel({ freq: 'weekly', days: [1, 4] }), 'Every week on Mon, Thu');

// --- labels / reminders ---
assert.equal(dueLabel(today, null, today), 'Today');
assert.equal(dueLabel('2026-12-12', '09:00', today), 'Tomorrow 09:00');
assert.equal(dueLabel('2026-12-14', null, today), 'Mon');
assert.equal(reminderAt('2026-12-12', '09:30', 10), new Date(2026, 11, 12, 9, 20).getTime());
assert.equal(reminderAt('2026-12-12', null, 0), new Date(2026, 11, 12, 9, 0).getTime());
assert.equal(reminderAt(null, null, 0), null);

// --- quick add ---
const now = new Date(2026, 11, 11, 10, 0); // Fri 11 Dec 2026, 10:00
const q = parseQuickAdd('Pay rent tomorrow 9am p1 #Home every month', now);
assert.equal(q.title, 'Pay rent');
assert.equal(q.priority, 1);
assert.equal(q.project, 'Home');
assert.equal(q.due_day, '2026-12-12');
assert.equal(q.due_time, '09:00');
assert.deepEqual(q.recur, { freq: 'monthly', day: 12 });
assert.deepEqual(q.chips, ['Tomorrow 09:00', 'Every month on the 12th', 'P1', '#Home']);

const q2 = parseQuickAdd('Gym every mon, wed and fri 6:30pm', now);
assert.equal(q2.title, 'Gym');
assert.deepEqual(q2.recur, { freq: 'weekly', days: [1, 3, 5] });
assert.equal(q2.due_day, today, 'Friday is today');
assert.equal(q2.due_time, '18:30');

assert.equal(parseQuickAdd('Call mom next friday', now).due_day, '2026-12-18');
assert.equal(parseQuickAdd('Submit lab file monday p2', now).due_day, '2026-12-14');
assert.equal(parseQuickAdd('Exam form 15 jan', now).due_day, '2027-01-15');
assert.equal(parseQuickAdd('Dentist dec 20 at 17:15', now).due_time, '17:15');
assert.equal(parseQuickAdd('Read in 3 days', now).due_day, addDays(today, 3));
assert.deepEqual(parseQuickAdd('Stretch daily', now).recur, { freq: 'daily' });
const plain = parseQuickAdd('Buy milk and eggs', now);
assert.equal(plain.title, 'Buy milk and eggs');
assert.equal(plain.due_day, undefined);
assert.equal(parseQuickAdd('Monthly report review', now).title, 'report review', 'known limitation: keywords are eaten');
const tom = parseQuickAdd('Call Tom', now);
assert.equal(tom.title, 'Call Tom', 'a name is not "tomorrow"');
assert.equal(tom.due_day, undefined);
assert.equal(parseQuickAdd('Submit tmrw 12pm', now).due_time, '12:00', '12pm is noon');
assert.equal(parseQuickAdd('Submit tmrw 12am', now).due_time, '00:00', '12am is midnight');


// --- several reminders per task ---
assert.deepEqual(parseReminds('10,60', null), [60, 10]);
assert.deepEqual(parseReminds('60,60,0', 5), [60, 0]); // list wins over the legacy single value, deduped
assert.deepEqual(parseReminds(null, 10), [10]);
assert.deepEqual(parseReminds(null, null), []);
assert.deepEqual(parseReminds('', 0), [0]);

// ---------- board ----------
{
  const T0 = '2026-12-10';
  const mk = (id: string, p: Partial<{ priority: number; due_day: string | null; done_at: number | null; stage: string | null; project_id: string | null }>) =>
    ({ id, priority: 4, due_day: null, due_time: null, done_at: null, created_at: 1, stage: null, project_id: null, ...p });
  const ts = [
    mk('a', { priority: 1, due_day: '2026-12-09' }), mk('b', { stage: 'doing', due_day: T0, project_id: 'pr' }),
    mk('c', { done_at: 5 }), mk('d', { due_day: '2026-12-12', priority: 2 }),
  ];
  const ids = (cs: { key: string; tasks: { id: string }[] }[]) => Object.fromEntries(cs.map((c) => [c.key, c.tasks.map((t) => t.id).join('')]));
  assert.deepEqual(ids(boardColumns(ts, 'stage', T0)), { todo: 'ad', doing: 'b', done: 'c' });
  assert.deepEqual(ids(boardColumns(ts, 'priority', T0)), { p1: 'a', p2: 'd', p3: '', p4: 'b' });
  assert.deepEqual(ids(boardColumns(ts, 'due', T0)), { overdue: 'a', today: 'b', upcoming: 'd', none: '' });
  assert.deepEqual(ids(boardColumns(ts, 'project', T0, [{ id: 'pr', name: 'College' }])), { inbox: 'ad', pr: 'b' });
  assert.deepEqual(dropInto('stage', 'done', T0), { complete: true });
  assert.deepEqual(dropInto('stage', 'todo', T0), { reopen: true, set: { stage: null } });
  assert.deepEqual(dropInto('due', 'upcoming', T0), { set: { due_day: '2026-12-11' } });
  assert.equal(dropInto('due', 'overdue', T0), null);
  assert.deepEqual(dropInto('project', 'inbox', T0), { set: { project_id: null } });
}
console.log('tasks.test: all passed');

// validTitle: a name needs a letter or digit
{
  const { validTitle } = await import('./logic.ts');
  assert.equal(validTitle(''), false);
  assert.equal(validTitle('   '), false);
  assert.equal(validTitle('.'), false);
  assert.equal(validTitle('-!'), false);
  assert.equal(validTitle('Call Tom'), true);
  assert.equal(validTitle('पढ़ाई'), true);
  assert.equal(validTitle('5k run'), true);
}
