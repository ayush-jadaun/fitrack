import { db, now } from '../db';
import { SCHEMA_V1 } from '../schema/schema';
import { EXERCISES, FOODS, exerciseId } from '../schema/seed';
import { SCHEMA_V2, SCHEMA_V5 } from '../schema/sync';
import { MICROS, SCHEMA_V3 } from '@/features/nutrition/micros';
import { USDA_SR_LEGACY } from '../schema/usda';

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
    const cols = ['kcal', 'protein', 'carbs', 'fat', 'fibre', ...MICROS.map((m) => m.k)] as const;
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
