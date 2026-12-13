// TASKS module tables (migration v19). Pure SQL strings, importable from node tests.
// Unreleased: safe to edit until the first iPhone build ships, then append-only like every migration.
// Subtasks live in their own table (not a self-reference) so synced rows apply parent-first.
export const SCHEMA_TASKS = `
CREATE TABLE task_projects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#C6F432',
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE task_items (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT REFERENCES task_projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  notes TEXT,
  priority INTEGER NOT NULL DEFAULT 4 CHECK (priority BETWEEN 1 AND 4),
  due_day TEXT,
  due_time TEXT,
  remind_min INTEGER,
  recur TEXT,
  done_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX task_items_open ON task_items (done_at, due_day);
CREATE TABLE task_subtasks (
  id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL REFERENCES task_items(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX task_subtasks_task ON task_subtasks (task_id, order_index);
`;

/** Tables mirrored to Supabase (parent tables first) [table, primary key]. */
export const SYNCED_TASKS: [table: string, pk: string][] = [
  ['task_projects', 'id'], ['task_items', 'id'], ['task_subtasks', 'id'],
];

// v25: notes (free text, optional list/task link) and task-close summaries (kind 'summary', mood 1 tough … 3 went well).
export const SCHEMA_TASK_NOTES = `
CREATE TABLE task_notes (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  pinned INTEGER NOT NULL DEFAULT 0,
  project_id TEXT REFERENCES task_projects(id) ON DELETE SET NULL,
  task_id TEXT REFERENCES task_items(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'note' CHECK (kind IN ('note','summary')),
  mood INTEGER CHECK (mood BETWEEN 1 AND 3),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX task_notes_updated ON task_notes (updated_at);
CREATE INDEX task_notes_task ON task_notes (task_id);
`;
export const SYNCED_TASK_NOTES: [table: string, pk: string][] = [['task_notes', 'id']];
