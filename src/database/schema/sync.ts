import { SYNCED_ATTENDANCE } from './attendance.ts';
import { SYNCED_MONEY } from './money.ts';
import { SYNCED_HABITS } from './habits.ts';
import { SYNCED_TASKS, SYNCED_TASK_NOTES } from './tasks.ts';
import { SYNCED_HEALTH } from './health.ts';

// Tables mirrored to the optional cloud, parent tables first (FK-safe apply order).
// gps_points travel inside their run row; progress_photos stay on-device (files aren't synced).
// Frozen: the tables migration v2 created triggers for. Never edit (shipped migration).
const V2_TABLES: [string, string][] = [
  ['settings', 'key'], ['exercises', 'id'], ['foods', 'id'], ['routines', 'id'], ['routine_exercises', 'id'],
  ['runs', 'id'], ['workouts', 'id'], ['workout_exercises', 'id'], ['workout_sets', 'id'],
  ['food_logs', 'id'], ['meal_templates', 'id'], ['meal_template_items', 'id'], ['water_logs', 'id'],
  ['body_measurements', 'id'], ['daily_steps', 'day'],
];

export const SYNCED: [table: string, pk: string][] = [
  ...V2_TABLES.slice(0, 5), ['weekly_plan', 'id'], ...V2_TABLES.slice(5), ['strength_goals', 'id'],
  ...SYNCED_ATTENDANCE, ...SYNCED_MONEY, ...SYNCED_HABITS, ...SYNCED_TASKS, ...SYNCED_HEALTH, ...SYNCED_TASK_NOTES,
];

const NOW_MS = `CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)`;
// Only record changes while sync is enabled, and never while applying pulled rows (no echo).
const GUARD = `EXISTS (SELECT 1 FROM sync_state WHERE key = 'enabled') AND NOT EXISTS (SELECT 1 FROM sync_state WHERE key = 'applying')`;

export const syncTriggers = (tables: [string, string][]) => tables.map(([t, pk]) => {
  const extra = t === 'settings' ? ` AND NEW.key = 'app'` : '';
  const extraOld = t === 'settings' ? ` AND OLD.key = 'app'` : '';
  return ['INSERT', 'UPDATE', 'DELETE'].map((op) => {
    const row = op === 'DELETE' ? 'OLD' : 'NEW';
    return `CREATE TRIGGER sync_${t}_${op.toLowerCase()} AFTER ${op} ON ${t} WHEN ${GUARD}${op === 'DELETE' ? extraOld : extra}
BEGIN INSERT INTO sync_changes (tbl, pk, at) VALUES ('${t}', ${row}.${pk}, ${NOW_MS}); END;`;
  }).join('\n');
}).join('\n');

export const SCHEMA_V2 = `
CREATE TABLE sync_changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT);
${syncTriggers(V2_TABLES)}
`;

// v11: strength goals per exercise ("Chest press 30 kg, then 50, then 70"), synced
export const SCHEMA_V11 = `
CREATE TABLE strength_goals (
  id TEXT PRIMARY KEY NOT NULL,
  exercise_id TEXT NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  target_kg REAL NOT NULL,
  reps INTEGER NOT NULL DEFAULT 1,       -- target weight for at least this many reps in one set
  deadline INTEGER,                      -- epoch ms, NULL = no deadline
  achieved_at INTEGER,                   -- start time of the workout that first hit it
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX strength_goals_ex ON strength_goals(exercise_id);
${syncTriggers([['strength_goals', 'id']])}
`;

// v5: weekly training plan (day of week -> routines), synced like everything else
export const SCHEMA_V5 = `
CREATE TABLE weekly_plan (
  id TEXT PRIMARY KEY NOT NULL,
  dow INTEGER NOT NULL CHECK (dow BETWEEN 0 AND 6),   -- 0 = Sunday
  routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 0,
  UNIQUE (dow, routine_id)
);
CREATE INDEX weekly_plan_dow ON weekly_plan(dow, order_index);
${syncTriggers([['weekly_plan', 'id']])}
`;
