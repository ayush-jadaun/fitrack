import { db, now } from '../db';
import { SCHEMA_V1 } from '../schema/schema';
import { EXERCISES, FOODS, exerciseId } from '../schema/seed';
import { SCHEMA_V2, SCHEMA_V5 } from '../schema/sync';
import { SCHEMA_V3, SCHEMA_V7, V3_KEYS, V7_KEYS } from '@/features/nutrition/micros';
import { USDA_EXTRA, USDA_SR_LEGACY } from '../schema/usda';

// Append-only: each entry upgrades from index -> index+1. Never edit a shipped migration.
const MIGRATIONS: (() => Promise<void>)[] = [
  async () => {
    await db.execAsync(SCHEMA_V1);
    const t = now();
    for (const [name, cat, eq, pri, sec, ins] of EXERCISES) {
      await db.runAsync(
        'INSERT INTO exercises VALUES (?,?,?,?,?,?,?,0,?,?)',
        exerciseId(name), name, cat, eq, pri, sec, ins, t, t,
      );
    }
    for (const [name, sn, sg, kcal, p, c, f, fib, src] of FOODS) {
      await db.runAsync(
        'INSERT INTO foods VALUES (?,?,?,?,?,?,?,?,?,?,0,0,?,?)',
        'food_' + exerciseId(name).slice(3), name, sn, sg, kcal, p, c, f, fib, src, t, t,
      );
    }
  },
  // v2: change tracking for optional cloud sync
  async () => {
    await db.execAsync(SCHEMA_V2);
  },
  // v3: micronutrients on foods (per 100 g, NULL = unknown)
  async () => {
    await db.execAsync(SCHEMA_V3);
  },
  // v4: official USDA FDC (SR Legacy) macros + micros for built-in USDA foods, with FDC ID as source
  async () => {
    // frozen to the v3 columns: later nutrients do not exist yet when this runs on a fresh install
    const cols = ['kcal', 'protein', 'carbs', 'fat', 'fibre', ...V3_KEYS] as const;
    for (const r of USDA_SR_LEGACY) {
      await db.runAsync(
        `UPDATE foods SET ${cols.map((c) => `${c} = ?`).join(', ')}, source = ?, updated_at = ? WHERE id = ? AND is_custom = 0`,
        ...cols.map((c) => (c === 'fibre' ? r.fibre ?? 0 : r[c])), `USDA FDC SR Legacy #${r.fdc}`, now(), r.id,
      );
    }
  },
  // v5: weekly training plan
  async () => {
    await db.execAsync(SCHEMA_V5);
  },
  // v6: more breads, milks, coffee/tea/chai (USDA or recipes of USDA ingredients); clearer Indian names
  async () => {
    // frozen to the v3 columns: later nutrients do not exist yet when this runs on a fresh install
    const cols = ['kcal', 'protein', 'carbs', 'fat', 'fibre', ...V3_KEYS] as const;
    const t = now();
    for (const r of USDA_EXTRA) {
      await db.runAsync(
        `INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, ${cols.join(', ')}, source, is_custom, favorite, created_at, updated_at)
         VALUES (?,?,?,?, ${cols.map(() => '?').join(',')}, ?, 0, 0, ?, ?)`,
        r.id, r.name, r.serving_name, r.serving_g,
        ...cols.map((c) => (c === 'fibre' ? r.fibre ?? 0 : r[c])),
        r.fdc ? `USDA FDC SR Legacy #${r.fdc}` : 'Recipe of USDA ingredients (typical cup; verify)', t, t,
      );
    }
    for (const [id, name] of [
      ['food_bread_white', 'Bread, white (maida)'],
      ['food_bread_whole_wheat', 'Bread, whole wheat (100% atta, 0% maida)'],
      ['food_milk_whole', 'Milk, whole / toned (~3% fat)'],
    ]) await db.runAsync('UPDATE foods SET name = ?, updated_at = ? WHERE id = ? AND is_custom = 0', name, t, id);
  },
  // v7: 12 more nutrients (B1/B2/B3/B6, E, K, phosphorus, selenium, copper, manganese, omega-3 ALA, EPA+DHA)
  async () => {
    await db.execAsync(SCHEMA_V7);
    const t = now();
    for (const r of [...USDA_SR_LEGACY, ...USDA_EXTRA]) {
      await db.runAsync(
        `UPDATE foods SET ${V7_KEYS.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ? AND is_custom = 0`,
        ...V7_KEYS.map((k) => r[k]), t, r.id,
      );
    }
  },
  // v8: per-entry macro overrides ("today's dal had more oil"); NULL = use the food's values
  async () => {
    await db.execAsync(`
      ALTER TABLE food_logs ADD COLUMN o_kcal REAL;
      ALTER TABLE food_logs ADD COLUMN o_protein REAL;
      ALTER TABLE food_logs ADD COLUMN o_carbs REAL;
      ALTER TABLE food_logs ADD COLUMN o_fat REAL;
    `);
  },
];

export async function migrate() {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let v = row?.user_version ?? 0;
  while (v < MIGRATIONS.length) {
    // each step is atomic: a crash mid-migration leaves the previous version intact
    await db.withTransactionAsync(async () => {
      await MIGRATIONS[v]();
      await db.execAsync(`PRAGMA user_version = ${v + 1}`);
    });
    v++;
  }
}
