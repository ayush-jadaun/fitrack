// Run: node src/features/tasks/notes.test.ts
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_TASKS, SCHEMA_TASK_NOTES, SYNCED_TASKS, SYNCED_TASK_NOTES } from '../../database/schema/tasks.ts';
import { SYNCED, syncTriggers } from '../../database/schema/sync.ts';
import { editedAgo, excerpt, isBlank, moodEmoji, noteTitle, notesQuery, parseChecks, taskLines, toggleCheck } from './notes.ts';

// --- title fallback ---
assert.equal(noteTitle({ title: '  Groceries ', body: 'milk' }), 'Groceries');
assert.equal(noteTitle({ title: '', body: '\n\n  Trip ideas \nGoa' }), 'Trip ideas', 'first non-empty body line');
assert.equal(noteTitle({ title: '', body: '- [ ] call bank\n' }), 'call bank', 'checkbox marker stripped');
assert.equal(noteTitle({ title: ' ', body: '' }), 'Untitled');
assert.ok(isBlank(' ', '\n '));
assert.ok(!isBlank('', 'x'));

// --- excerpt ---
assert.equal(excerpt({ title: 'T', body: 'a\n\nb' }), 'a · b');
assert.equal(excerpt({ title: '', body: 'Head\nrest' }), 'rest', 'line used as title is skipped');
assert.equal(excerpt({ title: 'T', body: '- [ ] eggs\n- [x] milk' }), '☐ eggs · ☑ milk');
const long = excerpt({ title: 'T', body: 'x'.repeat(500) }, 20);
assert.equal(long.length, 20);
assert.ok(long.endsWith('…'));

// --- checkboxes ---
const body = 'Shopping\n- [ ] eggs\n  - [x] milk\n- [] not a box';
assert.deepEqual(parseChecks(body), [{ line: 1, done: false, text: 'eggs' }, { line: 2, done: true, text: 'milk' }]);
assert.equal(toggleCheck(body, 1), 'Shopping\n- [x] eggs\n  - [x] milk\n- [] not a box');
assert.equal(toggleCheck(body, 2), 'Shopping\n- [ ] eggs\n  - [ ] milk\n- [] not a box', 'indent kept');
assert.equal(toggleCheck(body, 0), body, 'non-checkbox line untouched');
assert.deepEqual(taskLines('# Plan\n\n- [ ] book cab\nfree text'), ['Plan', 'book cab', 'free text']);

assert.equal(moodEmoji(3), '😀');
assert.equal(moodEmoji(null), '');
assert.equal(editedAgo(1_000_000, 1_000_000 + 5 * 60_000), '5 min ago');
assert.equal(editedAgo(0, 30 * 3_600_000), 'yesterday');

// --- schema, sync, list query on real SQLite ---
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
db.exec('CREATE TABLE sync_changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, at INTEGER NOT NULL); CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT);');
db.exec(SCHEMA_TASKS + '\n' + syncTriggers(SYNCED_TASKS));
db.exec(SCHEMA_TASK_NOTES + '\n' + syncTriggers(SYNCED_TASK_NOTES));
const order = SYNCED.map(([t]) => t);
assert.ok(order.indexOf('task_notes') > order.indexOf('task_items') && order.indexOf('task_notes') > order.indexOf('task_projects'), 'parents sync first');
db.exec("INSERT INTO sync_state VALUES ('enabled','1')");
db.exec("INSERT INTO task_projects (id,name,color,created_at,updated_at) VALUES ('p','College','#f00',1,1)");
db.exec("INSERT INTO task_items (id,project_id,title,created_at,updated_at) VALUES ('t','p','Essay',1,1)");
const note = db.prepare('INSERT INTO task_notes (id,title,body,pinned,project_id,task_id,kind,mood,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
note.run('n1', 'Old', 'gym plan', 0, null, null, 'note', null, 1, 1);
note.run('n2', '', 'Recent idea 50%', 0, 'p', null, 'note', null, 3, 3);
note.run('n3', 'Pinned', 'gym bag', 1, null, null, 'note', null, 2, 2);
note.run('s1', 'Essay', 'went fine', 0, 'p', 't', 'summary', 3, 4, 4);
assert.throws(() => note.run('x', '', '', 0, null, null, 'other', null, 1, 1), 'kind check');
assert.throws(() => note.run('y', '', '', 0, null, null, 'summary', 4, 1, 1), 'mood 1..3');
const list = (o: Parameters<typeof notesQuery>[0]) => {
  const b = notesQuery(o);
  return (db.prepare(b.sql).all(...b.params) as { id: string; project_color: string | null }[]);
};
assert.deepEqual(list({ limit: 10 }).map((r) => r.id), ['n3', 's1', 'n2', 'n1'], 'pinned first, then updated_at desc');
assert.deepEqual(list({ limit: 2, offset: 2 }).map((r) => r.id), ['n2', 'n1'], 'paged');
assert.deepEqual(list({ q: 'GYM', limit: 10 }).map((r) => r.id), ['n3', 'n1'], 'search title/body');
assert.deepEqual(list({ q: 'gym bag', limit: 10 }).map((r) => r.id), ['n3'], 'all words');
assert.deepEqual(list({ q: '50%', limit: 10 }).map((r) => r.id), ['n2'], 'LIKE escaped');
assert.deepEqual(list({ kind: 'summary', limit: 10 }).map((r) => r.id), ['s1']);
assert.deepEqual(list({ kind: 'note', limit: 10 }).map((r) => r.id), ['n3', 'n2', 'n1']);
assert.equal(list({ q: 'idea', limit: 1 })[0].project_color, '#f00', 'project joined');
db.exec("DELETE FROM task_items WHERE id = 't'");
assert.equal((db.prepare("SELECT task_id FROM task_notes WHERE id = 's1'").get() as { task_id: null }).task_id, null, 'task delete keeps summary');
assert.ok((db.prepare("SELECT COUNT(*) n FROM sync_changes WHERE tbl = 'task_notes'").get() as { n: number }).n >= 5, 'notes tracked for sync');

console.log('notes ok');
