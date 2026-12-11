// v20: one row per day of wearable data read from Apple Health / Health Connect (e.g. a Gabit smart ring).
export const SCHEMA_HEALTH = `
CREATE TABLE daily_health (
  day TEXT PRIMARY KEY NOT NULL,
  sleep_min REAL, deep_min REAL, rem_min REAL, awake_min REAL,
  rhr REAL, hrv REAL, active_kcal REAL, vo2max REAL,
  source TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);`;

export const SYNCED_HEALTH: [table: string, pk: string][] = [['daily_health', 'day']];
