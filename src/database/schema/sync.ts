// Tables mirrored to the optional cloud, parent tables first (FK-safe apply order).
// gps_points travel inside their run row; progress_photos stay on-device (files aren't synced).
export const SYNCED: [table: string, pk: string][] = [
  ['settings', 'key'], ['exercises', 'id'], ['foods', 'id'], ['routines', 'id'], ['routine_exercises', 'id'],
  ['runs', 'id'], ['workouts', 'id'], ['workout_exercises', 'id'], ['workout_sets', 'id'],
  ['food_logs', 'id'], ['meal_templates', 'id'], ['meal_template_items', 'id'], ['water_logs', 'id'],
  ['body_measurements', 'id'], ['daily_steps', 'day'],
];

const NOW_MS = `CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)`;
// Only record changes while sync is enabled, and never while applying pulled rows (no echo).
const GUARD = `EXISTS (SELECT 1 FROM sync_state WHERE key = 'enabled') AND NOT EXISTS (SELECT 1 FROM sync_state WHERE key = 'applying')`;

export const SCHEMA_V2 = `
CREATE TABLE sync_changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT);
${SYNCED.map(([t, pk]) => {
  const extra = t === 'settings' ? ` AND NEW.key = 'app'` : '';
  const extraOld = t === 'settings' ? ` AND OLD.key = 'app'` : '';
  return ['INSERT', 'UPDATE', 'DELETE'].map((op) => {
    const row = op === 'DELETE' ? 'OLD' : 'NEW';
    return `CREATE TRIGGER sync_${t}_${op.toLowerCase()} AFTER ${op} ON ${t} WHEN ${GUARD}${op === 'DELETE' ? extraOld : extra}
BEGIN INSERT INTO sync_changes (tbl, pk, at) VALUES ('${t}', ${row}.${pk}, ${NOW_MS}); END;`;
  }).join('\n');
}).join('\n')}
`;
