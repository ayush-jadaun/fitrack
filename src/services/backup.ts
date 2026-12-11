import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { backupDatabaseAsync, deserializeDatabaseAsync } from 'expo-sqlite';
import { db, dayKey } from '@/database/db';
import { migrate } from '@/database/migrations';
import { photoDir } from '@/database/repositories/body';

async function shareFile(name: string, content: string | Uint8Array, mimeType: string) {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  await f.write(content);
  await Sharing.shareAsync(f.uri, { mimeType, dialogTitle: name });
}

/**
 * Full backup = a standalone SQLite file. Progress photos are embedded as BLOBs in a
 * `backup_photos` table of the copy, so one file restores everything.
 */
export async function createBackup() {
  await db.execAsync('PRAGMA wal_checkpoint(TRUNCATE)');
  const copy = await deserializeDatabaseAsync(await db.serializeAsync());
  await copy.execAsync('CREATE TABLE backup_photos (name TEXT PRIMARY KEY, data BLOB NOT NULL)');
  const dir = photoDir();
  if (dir.exists) {
    for (const f of dir.list()) {
      if (f instanceof File) await copy.runAsync('INSERT INTO backup_photos VALUES (?, ?)', f.name, await f.bytes());
    }
  }
  const bytes = await copy.serializeAsync();
  await copy.closeAsync();
  await shareFile(`kaizen-backup-${dayKey()}.db`, bytes, 'application/x-sqlite3');
}

/** Replaces ALL current data with the backup's. Caller must confirm with the user first. */
export async function restoreBackup(): Promise<string> {
  const pick = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
  if (pick.canceled) return 'cancelled';
  const src = await deserializeDatabaseAsync(await new File(pick.assets[0].uri).bytes());
  try {
    const ok = await src.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('runs','workouts','food_logs','body_measurements')");
    if ((ok?.n ?? 0) < 4) throw new Error('This file is not a Kaizen (FitOS) backup.');
    // restore photo files, then strip the photo table before copying into the live DB
    const hasPhotos = await src.getFirstAsync("SELECT 1 FROM sqlite_master WHERE name = 'backup_photos'");
    if (hasPhotos) {
      const dir = photoDir();
      if (!dir.exists) dir.create({ intermediates: true });
      for (const p of await src.getAllAsync<{ name: string; data: Uint8Array }>('SELECT name, data FROM backup_photos')) {
        const f = new File(dir, p.name);
        if (!f.exists) { f.create(); await f.write(p.data); }
      }
      await src.execAsync('DROP TABLE backup_photos');
    }
    await backupDatabaseAsync({ sourceDatabase: src, destDatabase: db });
  } finally {
    await src.closeAsync();
  }
  await migrate(); // upgrade if the backup came from an older app version
  return 'restored';
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows: Record<string, unknown>[]) =>
  rows.length ? [Object.keys(rows[0]).join(','), ...rows.map((r) => Object.values(r).map(csvCell).join(','))].join('\n') : 'no data';
const iso = (col: string) => `strftime('%Y-%m-%dT%H:%M:%SZ', ${col} / 1000, 'unixepoch')`;

const EXPORTS = {
  workouts: `SELECT ${iso('w.start_time')} AS start_utc, w.name AS workout, e.name AS exercise, ws.set_number, ws.set_type,
             ws.weight_kg, ws.reps, ws.weight_kg * ws.reps AS volume_kg, w.notes
             FROM workout_sets ws JOIN workout_exercises we ON we.id = ws.workout_exercise_id JOIN workouts w ON w.id = we.workout_id
             JOIN exercises e ON e.id = we.exercise_id WHERE w.status = 'completed' AND ws.completed = 1 ORDER BY w.start_time, we.order_index, ws.set_number`,
  nutrition: `SELECT l.day, l.meal, f.name AS food, l.grams, ROUND(COALESCE(l.o_kcal, f.kcal * l.grams / 100), 1) AS kcal, ROUND(COALESCE(l.o_protein, f.protein * l.grams / 100), 1) AS protein_g,
              ROUND(COALESCE(l.o_carbs, f.carbs * l.grams / 100), 1) AS carbs_g, ROUND(COALESCE(l.o_fat, f.fat * l.grams / 100), 1) AS fat_g, ROUND(f.fibre * l.grams / 100, 1) AS fibre_g, f.source
              FROM food_logs l JOIN foods f ON f.id = l.food_id ORDER BY l.day, l.logged_at`,
  body: `SELECT ${iso('recorded_at')} AS recorded_utc, type, value, unit, source, notes FROM body_measurements ORDER BY recorded_at`,
  runs: `SELECT ${iso('start_time')} AS start_utc, mode, ROUND(distance_m) AS distance_m, ROUND(duration_s) AS duration_s, ROUND(moving_s) AS moving_s,
         ROUND(avg_pace) AS avg_pace_s_per_km, ROUND(elev_gain_m) AS elev_gain_m, ROUND(calories) AS est_kcal, notes
         FROM runs WHERE status = 'completed' ORDER BY start_time`,
};

export async function exportCsv(kind: keyof typeof EXPORTS) {
  const rows = await db.getAllAsync<Record<string, unknown>>(EXPORTS[kind]);
  await shareFile(`kaizen-${kind}-${dayKey()}.csv`, toCsv(rows), 'text/csv');
}

/** Deletes every user record and photo. Built-in exercises and foods stay. */
export async function deleteAllData() {
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM gps_points; DELETE FROM runs; DELETE FROM workout_sets; DELETE FROM workout_exercises; DELETE FROM workouts;
      DELETE FROM routine_exercises; DELETE FROM routines; DELETE FROM food_logs; DELETE FROM meal_template_items; DELETE FROM meal_templates;
      DELETE FROM water_logs; DELETE FROM body_measurements; DELETE FROM progress_photos; DELETE FROM daily_steps; DELETE FROM settings;
      DELETE FROM foods WHERE is_custom = 1; DELETE FROM exercises WHERE is_custom = 1; UPDATE foods SET favorite = 0;
    `);
  });
  const dir = photoDir();
  if (dir.exists) dir.delete();
}
