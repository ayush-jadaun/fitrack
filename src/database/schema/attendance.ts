// ATTENDANCE module tables (migration v16). Pure SQL strings, importable from node tests.
// Unreleased: safe to edit until the first iPhone build ships, then append-only like every migration.
//
// att_subjects: one row per subject; labs are their own subjects (kind = 'lab') with their own %.
//   initial_attended / initial_total let you start mid-semester from the college portal numbers.
// att_slots:    weekly timetable (dow 0 = Sunday, times 'HH:MM').
// att_records:  one row per class held: present / absent / cancelled. slot_id NULL = extra/makeup class.
// att_holidays: day ranges with no classes (inclusive, YYYY-MM-DD).
// att_semester: single row 'current' with semester dates and the after-college reminder.
export const SCHEMA_ATTENDANCE = `
CREATE TABLE att_subjects (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'lecture' CHECK (kind IN ('lecture', 'lab')),
  min_pct REAL NOT NULL DEFAULT 75,
  initial_attended INTEGER NOT NULL DEFAULT 0,
  initial_total INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE att_slots (
  id TEXT PRIMARY KEY NOT NULL,
  subject_id TEXT NOT NULL REFERENCES att_subjects(id) ON DELETE CASCADE,
  dow INTEGER NOT NULL CHECK (dow BETWEEN 0 AND 6),
  start TEXT NOT NULL,
  end_time TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX att_slots_dow ON att_slots(dow, start);
CREATE TABLE att_records (
  id TEXT PRIMARY KEY NOT NULL,
  subject_id TEXT NOT NULL REFERENCES att_subjects(id) ON DELETE CASCADE,
  slot_id TEXT REFERENCES att_slots(id) ON DELETE SET NULL,
  day TEXT NOT NULL,
  start TEXT,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'cancelled')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX att_records_slot_day ON att_records(slot_id, day) WHERE slot_id IS NOT NULL;
CREATE INDEX att_records_subject ON att_records(subject_id, day);
CREATE TABLE att_holidays (
  id TEXT PRIMARY KEY NOT NULL,
  from_day TEXT NOT NULL,
  to_day TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE att_semester (
  id TEXT PRIMARY KEY NOT NULL,
  start_day TEXT,
  end_day TEXT,
  remind_on INTEGER NOT NULL DEFAULT 1,
  remind_at TEXT NOT NULL DEFAULT '17:30',
  updated_at INTEGER NOT NULL
);
`;

/** Tables mirrored to Supabase (parent tables first) [table, primary key]. */
export const SYNCED_ATTENDANCE: [table: string, pk: string][] = [
  ['att_subjects', 'id'], ['att_slots', 'id'], ['att_records', 'id'], ['att_holidays', 'id'], ['att_semester', 'id'],
];
