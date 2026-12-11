// HABITS module tables (migration v18). Pure SQL strings, importable from node tests.
// Unreleased: safe to edit until the first iPhone build ships, then append-only like every migration.
//
// kind: 'yesno' (tick once on scheduled days) | 'count' (reach `target` per scheduled day, e.g. 8 glasses)
//       'quit' (clean days; a log is a slip) | 'weekly' (`target` times per Mon–Sun week, any days)
// Logs: one row per habit per day, id = habit_id || ':' || day so two devices never create duplicate days.
// value = done flag (yesno/weekly), count reached (count), or slips that day (quit).
export const SCHEMA_HABITS = `
CREATE TABLE habit_habits (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('yesno', 'count', 'quit', 'weekly')),
  icon TEXT NOT NULL DEFAULT 'checkmark-circle',
  color TEXT NOT NULL DEFAULT '#C6F432',
  target INTEGER NOT NULL DEFAULT 1 CHECK (target >= 1),
  unit TEXT,
  days TEXT NOT NULL DEFAULT '0123456',
  reminder TEXT,
  start_day TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE habit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  habit_id TEXT NOT NULL REFERENCES habit_habits(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX habit_logs_habit_day ON habit_logs(habit_id, day);
CREATE INDEX habit_logs_day ON habit_logs(day);
`;

/** Tables mirrored to Supabase (parent tables first) [table, primary key]. */
export const SYNCED_HABITS: [table: string, pk: string][] = [['habit_habits', 'id'], ['habit_logs', 'id']];
