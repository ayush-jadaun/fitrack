import { db, now } from '../db';
import { SCHEMA_V1 } from '../schema/schema';
import { EXERCISES, EXERCISES_V10, FOODS, exerciseId } from '../schema/seed';
import { SCHEMA_V11, SCHEMA_V2, SCHEMA_V5, syncTriggers } from '../schema/sync';
import { SCHEMA_V3, SCHEMA_V7, V3_KEYS, V7_KEYS } from '@/features/nutrition/micros';
import { USDA_EXTRA, USDA_SR_LEGACY } from '../schema/usda';
import { MICROS_V14 } from '../schema/usda_v14';
import { USDA_V15 } from '../schema/usda_v15';
import { USDA_RECIPES } from '../schema/usda_recipes';
import { SCHEMA_ATTENDANCE, SYNCED_ATTENDANCE } from '../schema/attendance';
import { SCHEMA_MONEY, SYNCED_MONEY } from '../schema/money';
import { SCHEMA_HABITS, SYNCED_HABITS } from '../schema/habits';
import { SCHEMA_TASKS, SCHEMA_TASK_NOTES, SYNCED_TASKS, SYNCED_TASK_NOTES } from '../schema/tasks';
import { SCHEMA_HEALTH, SYNCED_HEALTH } from '../schema/health';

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
  // v9: per-set targets in routines, JSON [{kg, reps}]; NULL = target_sets x target_reps at 0 kg
  async () => {
    await db.execAsync('ALTER TABLE routine_exercises ADD COLUMN sets_json TEXT;');
    // drinks + protein products people log daily (per 100 g/ml, typical labels)
    const t = now();
    const L = 'Typical label (verify)';
    const rows: [id: string, name: string, sn: string, sg: number, kcal: number, p: number, c: number, f: number, fib: number, sugar: number, na: number][] = [
      ['food_diet_cola', 'Diet cola (Diet Coke, Pepsi Black)', '1 can 330 ml', 330, 0.4, 0, 0.1, 0, 0, 0, 12],
      ['food_zero_cola', 'Zero-sugar cola (Coke Zero, Pepsi Zero)', '1 can 330 ml', 330, 0.3, 0, 0.1, 0, 0, 0, 12],
      ['food_lemon_soda', 'Lemon-lime soda (Sprite, 7UP)', '1 can 330 ml', 330, 41, 0, 10.4, 0, 0, 10.4, 9],
      ['food_lemon_soda_zero', 'Lemon-lime soda, zero sugar (Sprite Zero)', '1 can 330 ml', 330, 1, 0, 0.2, 0, 0, 0, 10],
      ['food_orange_soda', 'Orange soda (Fanta, Mirinda)', '1 can 330 ml', 330, 48, 0, 12.3, 0, 0, 12.3, 12],
      ['food_energy_drink', 'Energy drink (Red Bull, Monster)', '1 can 250 ml', 250, 45, 0, 11, 0, 0, 11, 40],
      ['food_energy_drink_sf', 'Energy drink, sugar-free', '1 can 250 ml', 250, 1.2, 0, 0.3, 0, 0, 0, 40],
      ['food_soda_water', 'Soda / sparkling water', '1 glass 250 ml', 250, 0, 0, 0, 0, 0, 0, 5],
      ['food_tonic_water', 'Tonic water', '1 can 300 ml', 300, 34, 0, 8.8, 0, 0, 8.8, 4],
      ['food_protein_shake_rtd', 'Protein shake, ready to drink', '1 bottle 250 ml', 250, 64, 10, 3.2, 1.2, 0.4, 2, 60],
      ['food_protein_bar', 'Protein bar', '1 bar', 60, 340, 33, 37, 12, 8, 8, 250],
      ['food_whey_isolate', 'Whey protein isolate', '1 scoop', 30, 370, 88, 3, 1.5, 0, 1.5, 300],
    ];
    for (const [id, name, sn, sg, kcal, p, c, f, fib, sugar, na] of rows) {
      await db.runAsync(
        `INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, kcal, protein, carbs, fat, fibre, source, is_custom, favorite, created_at, updated_at, sugar, sodium_mg)
         VALUES (?,?,?,?,?,?,?,?,?,?,0,0,?,?,?,?)`,
        id, name, sn, sg, kcal, p, c, f, fib, L, t, t, sugar, na,
      );
    }
  },
  // v10: thigh abduction/adduction, calf and toe raise variants
  async () => {
    const t = now();
    for (const [name, cat, eq, pri, sec, ins] of EXERCISES_V10) {
      await db.runAsync(
        `INSERT OR IGNORE INTO exercises (id, name, category, equipment, primary_muscles, secondary_muscles, instructions, is_custom, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,0,?,?)`,
        exerciseId(name), name, cat, eq, pri, sec, ins, t, t,
      );
    }
    // the original machine calf raise is a toe raise too: make it findable by that word
    await db.runAsync("UPDATE exercises SET name = 'Calf Raise Machine (toe raise)', updated_at = ? WHERE id = 'ex_calf_raise' AND is_custom = 0", t);
  },
  // v11: strength goals
  async () => {
    await db.execAsync(SCHEMA_V11);
  },
  // v12: stuffed parathas (homemade with some ghee; per 100 g, recipe estimates)
  async () => {
    const t = now();
    const rows: [string, string, number, number, number, number, number, number][] = [
      ['food_aloo_paratha', 'Aloo paratha (potato stuffed)', 130, 255, 5.6, 34, 11, 3.2],
      ['food_paneer_paratha', 'Paneer paratha', 130, 280, 10, 30, 13.5, 2.8],
      ['food_gobi_paratha', 'Gobi paratha (cauliflower stuffed)', 120, 235, 5.8, 31, 10, 3.5],
    ];
    for (const [id, name, sg, kcal, p, c, f, fib] of rows) {
      await db.runAsync(
        `INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, kcal, protein, carbs, fat, fibre, source, is_custom, favorite, created_at, updated_at)
         VALUES (?,?,'1 paratha',?,?,?,?,?,?,'Recipe estimate (homemade, some ghee)',0,0,?,?)`,
        id, name, sg, kcal, p, c, f, fib, t, t,
      );
    }
  },
  // v13: high-protein oats (from the user's pack label: 50 g = 182 kcal, 13 P, 28.7 C, 3 F, 8 g sugar, 0 added)
  // and the same bowl made with 250 ml skimmed milk (USDA nonfat milk: per 100 g 34 kcal, 3.4 P, 5 C, 0.1 F, 42 mg Na)
  async () => {
    const t = now();
    const rows: [string, string, string, number, number, number, number, number, number, number, string][] = [
      ['food_protein_oats', 'High-protein oats, dry', '50 g', 50, 364, 26, 57.4, 6, 16, 38, 'Pack label'],
      ['food_protein_oats_skim_milk', 'High-protein oats + 250 ml skimmed milk', '1 bowl (50 g + 250 ml)', 309, 87.1, 7, 13.3, 1.1, 6.6, 40, 'Pack label + USDA nonfat milk'],
    ];
    for (const [id, name, sn, sg, kcal, p, c, f, sugar, na, src] of rows) {
      await db.runAsync(
        `INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, kcal, protein, carbs, fat, fibre, source, is_custom, favorite, created_at, updated_at, sugar, sodium_mg)
         VALUES (?,?,?,?,?,?,?,?,0,?,0,1,?,?,?,?)`,
        id, name, sn, sg, kcal, p, c, f, src, t, t, sugar, na,
      );
    }
  },
  // v14: vitamins/minerals for roti, parathas, protein oats and whey, built from USDA ingredients
  // (scripts/usda-v14.mjs). Only fills unknown values; label macros, sugar and sodium stay as they are.
  async () => {
    for (const row of MICROS_V14) {
      const keys = Object.keys(row).filter((k) => k !== 'id' && k !== 'recipe' && row[k] != null);
      await db.runAsync(
        `UPDATE foods SET ${keys.map((k) => `${k} = COALESCE(${k}, ?)`).join(', ')}, updated_at = ? WHERE id = ?`,
        ...keys.map((k) => row[k] as number), now(), row.id,
      );
    }
  },
  // v15: fruits that were missing (guava, pomegranate, pineapple, chikoo, jamun, ...), full USDA values
  async () => {
    const t = now();
    for (const r of USDA_V15) {
      const cols = Object.keys(r).filter((k) => !['id', 'name', 'serving_name', 'serving_g', 'fdc', 'description'].includes(k));
      await db.runAsync(
        `INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, source, is_custom, favorite, created_at, updated_at, ${cols.join(', ')})
         VALUES (?,?,?,?,?,0,0,?,?, ${cols.map(() => '?').join(',')})`,
        r.id, r.name, r.serving_name, r.serving_g, `USDA FDC SR Legacy #${r.fdc}`, t, t, ...cols.map((k) => (k === 'fibre' ? r[k] ?? 0 : r[k]) as number | null),
      );
    }
  },
  // v16–v19: Kaizen modules. Each module owns its schema file (src/database/schema/<module>.ts).
  async () => { await db.execAsync(SCHEMA_ATTENDANCE + '\n' + syncTriggers(SYNCED_ATTENDANCE)); },
  async () => { await db.execAsync(SCHEMA_MONEY + '\n' + syncTriggers(SYNCED_MONEY)); },
  async () => { await db.execAsync(SCHEMA_HABITS + '\n' + syncTriggers(SYNCED_HABITS)); },
  async () => { await db.execAsync(SCHEMA_TASKS + '\n' + syncTriggers(SYNCED_TASKS)); },
  // v20: wearable data per day (sleep, resting HR, HRV, active calories, VO2 max) from Apple Health
  async () => { await db.execAsync(SCHEMA_HEALTH + '\n' + syncTriggers(SYNCED_HEALTH)); },
  // v21: home-cooked sabzis as USDA ingredient mixes (fali aloo), full macros + micros
  async () => {
    const t = now();
    for (const r of USDA_RECIPES) {
      const cols = Object.keys(r).filter((k) => !['id', 'name', 'serving_name', 'serving_g', 'source'].includes(k));
      await db.runAsync(
        `INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, source, is_custom, favorite, created_at, updated_at, ${cols.join(', ')})
         VALUES (?,?,?,?,?,0,0,?,?, ${cols.map(() => '?').join(',')})`,
        r.id, r.name, r.serving_name, r.serving_g, r.source, t, t, ...cols.map((k) => r[k] as number),
      );
    }
  },
  // v22: tasks can have several reminders ("60,10" = 1 h and 10 min before); remind_min keeps the first for old code
  async () => {
    await db.execAsync(`ALTER TABLE task_items ADD COLUMN remind_mins TEXT;
      UPDATE task_items SET remind_mins = CAST(remind_min AS TEXT) WHERE remind_min IS NOT NULL;`);
  },
  // v23: documents (academic calendar, timetables…): files live in the app's docs folder, rows here
  async () => {
    await db.execAsync(`CREATE TABLE IF NOT EXISTS docs (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, file TEXT NOT NULL, kind TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );`);
  },
  // v24: task board column. NULL = To do, 'doing' = Doing; Done is still done_at. Synced as part of the row.
  async () => {
    await db.execAsync('ALTER TABLE task_items ADD COLUMN stage TEXT;');
  },
  // v25: task_notes (notes + task-close summaries), synced
  async () => { await db.execAsync(SCHEMA_TASK_NOTES + '\n' + syncTriggers(SYNCED_TASK_NOTES)); },
  // v26: Burger King India Chicken Whopper, from the BK India app: 1 burger = 280 g, 667.2 kcal, 26.2 P, 59.1 C, 36.3 F,
  // 8.7 sugar, 8.1 sat fat, 1019.7 mg sodium. Stored per 100 g; fibre not published. (Newer foods come from Supabase food_catalog.)
  async () => {
    const t = now(), g = 280, per = (x: number) => Math.round((x / g) * 1000) / 10;
    await db.runAsync(
      `INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, kcal, protein, carbs, fat, fibre, source, is_custom, favorite, created_at, updated_at, sugar, sat_fat, sodium_mg)
       VALUES ('food_bk_chicken_whopper','Chicken Whopper (Burger King)','1 burger',?,?,?,?,?,0,'BK India app',0,1,?,?,?,?,?)`,
      g, per(667.2), per(26.2), per(59.1), per(36.3), t, t, per(8.7), per(8.1), per(1019.7),
    );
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
