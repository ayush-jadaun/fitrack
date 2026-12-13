import { db, now, uuid } from '../db';
import * as Haptics from 'expo-haptics';

// every log action buzzes once, from one place (UI feel, not data logic)
const buzz = () => { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
import { MICROS, type MicroValues } from '@/features/nutrition/micros';

export type Meal = 'breakfast' | 'lunch' | 'snacks' | 'dinner';
export const MEALS: Meal[] = ['breakfast', 'lunch', 'snacks', 'dinner'];
export type Food = {
  id: string; name: string; serving_name: string; serving_g: number;
  kcal: number; protein: number; carbs: number; fat: number; fibre: number; // per 100 g
  source: string; is_custom: number; favorite: number;
} & MicroValues;
export type Macros = { kcal: number; protein: number; carbs: number; fat: number; fibre: number };
export type LogOverride = { o_kcal: number | null; o_protein: number | null; o_carbs: number | null; o_fat: number | null };
export type LogRow = Food & { log_id: string; meal: Meal; grams: number; day: string } & LogOverride & { m: Macros; overridden: boolean };

/** Macros of one logged entry: the per-entry override when set (absolute for this portion), else food x grams. */
export const entryMacros = (f: Pick<Food, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre'>, grams: number, o?: Partial<LogOverride>): Macros => {
  const base = macrosFor(f, grams);
  if (!o || o.o_kcal == null) return base;
  return { kcal: o.o_kcal, protein: o.o_protein ?? base.protein, carbs: o.o_carbs ?? base.carbs, fat: o.o_fat ?? base.fat, fibre: base.fibre };
};

export const macrosFor = (f: Pick<Food, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre'>, grams: number): Macros => {
  const k = grams / 100;
  return { kcal: f.kcal * k, protein: f.protein * k, carbs: f.carbs * k, fat: f.fat * k, fibre: f.fibre * k };
};
export const sumMacros = (ms: Macros[]): Macros =>
  ms.reduce((a, m) => ({ kcal: a.kcal + m.kcal, protein: a.protein + m.protein, carbs: a.carbs + m.carbs, fat: a.fat + m.fat, fibre: a.fibre + m.fibre }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 });

/** Favorites first, then most-logged, then alphabetical. */
export const searchFoods = (q: string, limit = 80, offset = 0) =>
  db.getAllAsync<Food>(
    `SELECT f.* FROM foods f LEFT JOIN (SELECT food_id, COUNT(*) AS n FROM food_logs GROUP BY food_id) u ON u.food_id = f.id
     WHERE f.name LIKE ? ORDER BY f.favorite DESC, COALESCE(u.n, 0) DESC, f.name LIMIT ? OFFSET ?`,
    `%${q.trim()}%`, limit, offset,
  );

/** Most-logged foods with the usual amount (last used grams), for one-tap chips before typing. */
export const frequentFoods = (limit = 8) =>
  db.getAllAsync<Food & { last_grams: number; n: number }>(
    `SELECT f.*, u.n, (SELECT l2.grams FROM food_logs l2 WHERE l2.food_id = f.id ORDER BY l2.logged_at DESC LIMIT 1) AS last_grams
     FROM foods f JOIN (SELECT food_id, COUNT(*) AS n FROM food_logs GROUP BY food_id) u ON u.food_id = f.id
     ORDER BY u.n DESC LIMIT ?`, limit,
  );
export const getFood = (id: string) => db.getFirstAsync<Food>('SELECT * FROM foods WHERE id = ?', id);
export const toggleFavorite = (f: Food) => db.runAsync('UPDATE foods SET favorite = ?, updated_at = ? WHERE id = ?', f.favorite ? 0 : 1, now(), f.id);

export async function addCustomFood(f: Omit<Food, 'id' | 'is_custom' | 'favorite' | 'source'> & { source?: string }) {
  const id = uuid(), t = now();
  const mk = MICROS.map((m) => m.k);
  await db.runAsync(
    `INSERT INTO foods (id, name, serving_name, serving_g, kcal, protein, carbs, fat, fibre, source, is_custom, favorite, created_at, updated_at, ${mk.join(', ')})
     VALUES (?,?,?,?,?,?,?,?,?,?,1,0,?,?, ${mk.map(() => '?').join(',')})`,
    id, f.name, f.serving_name, f.serving_g, f.kcal, f.protein, f.carbs, f.fat, f.fibre, f.source || 'Custom entry', t, t,
    ...mk.map((k) => f[k] ?? null),
  );
  return id;
}

const insertLog = (foodId: string, meal: Meal, grams: number, day: string) =>
  db.runAsync('INSERT INTO food_logs (id, food_id, meal, grams, day, logged_at) VALUES (?,?,?,?,?,?)', uuid(), foodId, meal, grams, day, now());
export async function logFood(foodId: string, meal: Meal, grams: number, day: string) {
  await insertLog(foodId, meal, grams, day);
  buzz();
}
export const deleteLog = (id: string) => db.runAsync('DELETE FROM food_logs WHERE id = ?', id);
/** Delete a log entry now; the returned function puts the exact row back (for Undo). */
export async function removeLog(id: string) {
  const row = await db.getFirstAsync<Record<string, string | number | null>>('SELECT * FROM food_logs WHERE id = ?', id);
  await deleteLog(id);
  return async () => {
    if (!row) return;
    const k = Object.keys(row);
    await db.runAsync(`INSERT OR IGNORE INTO food_logs (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`, ...k.map((x) => row[x]));
  };
}
export const updateLogGrams = (id: string, grams: number) => db.runAsync('UPDATE food_logs SET grams = ? WHERE id = ?', grams, id);

export async function dayLogs(day: string): Promise<LogRow[]> {
  const rows = await db.getAllAsync<Omit<LogRow, 'm'>>(
    'SELECT f.*, l.id AS log_id, l.meal, l.grams, l.day, l.o_kcal, l.o_protein, l.o_carbs, l.o_fat FROM food_logs l JOIN foods f ON f.id = l.food_id WHERE l.day = ? ORDER BY l.logged_at',
    day,
  );
  return rows.map((r) => ({ ...r, m: entryMacros(r, r.grams, r), overridden: r.o_kcal != null }));
}

/** Daily totals for a range of local days (inclusive), for analytics. */
export const dailyTotals = (fromDay: string, toDay: string) =>
  db.getAllAsync<Macros & { day: string }>(
    `SELECT l.day, SUM(COALESCE(l.o_kcal, f.kcal * l.grams / 100)) AS kcal, SUM(COALESCE(l.o_protein, f.protein * l.grams / 100)) AS protein,
            SUM(COALESCE(l.o_carbs, f.carbs * l.grams / 100)) AS carbs, SUM(COALESCE(l.o_fat, f.fat * l.grams / 100)) AS fat, SUM(f.fibre * l.grams / 100) AS fibre
     FROM food_logs l JOIN foods f ON f.id = l.food_id WHERE l.day BETWEEN ? AND ? GROUP BY l.day ORDER BY l.day`,
    fromDay, toDay,
  );

/** Copy all items of one meal on one day into another day/meal (e.g. "same breakfast as yesterday"). */
export async function copyMeal(fromDay: string, fromMeal: Meal, toDay: string, toMeal: Meal) {
  const items = await db.getAllAsync<{ food_id: string; grams: number }>('SELECT food_id, grams FROM food_logs WHERE day = ? AND meal = ?', fromDay, fromMeal);
  await db.withTransactionAsync(async () => {
    for (const i of items) await logFood(i.food_id, toMeal, i.grams, toDay);
  });
  return items.length;
}

// ---------- meal templates ----------
export type Template = { id: string; name: string; items: number; kcal: number; protein: number };
export const listTemplates = () =>
  db.getAllAsync<Template>(
    `SELECT t.id, t.name, COUNT(i.id) AS items, COALESCE(SUM(f.kcal * i.grams / 100), 0) AS kcal, COALESCE(SUM(f.protein * i.grams / 100), 0) AS protein
     FROM meal_templates t LEFT JOIN meal_template_items i ON i.template_id = t.id LEFT JOIN foods f ON f.id = i.food_id
     GROUP BY t.id ORDER BY t.name`,
  );
export async function saveMealAsTemplate(name: string, day: string, meal: Meal) {
  const id = uuid();
  await db.withTransactionAsync(async () => {
    await db.runAsync('INSERT INTO meal_templates (id, name, created_at) VALUES (?,?,?)', id, name, now());
    await db.runAsync(
      'INSERT INTO meal_template_items (id, template_id, food_id, grams) SELECT lower(hex(randomblob(16))), ?, food_id, grams FROM food_logs WHERE day = ? AND meal = ?',
      id, day, meal,
    );
  });
}
export async function logTemplate(templateId: string, meal: Meal, day: string) {
  const items = await db.getAllAsync<{ food_id: string; grams: number }>('SELECT food_id, grams FROM meal_template_items WHERE template_id = ?', templateId);
  await db.withTransactionAsync(async () => {
    for (const i of items) await insertLog(i.food_id, meal, i.grams, day);
  });
  buzz();
}
export const deleteTemplate = (id: string) => db.runAsync('DELETE FROM meal_templates WHERE id = ?', id);

// ---------- water ----------
export async function addWater(ml: number, day: string) {
  await db.runAsync('INSERT INTO water_logs (id, ml, day, logged_at) VALUES (?,?,?,?)', uuid(), ml, day, now());
  buzz();
}
export const waterTotal = async (day: string) =>
  (await db.getFirstAsync<{ ml: number }>('SELECT COALESCE(SUM(ml), 0) AS ml FROM water_logs WHERE day = ?', day))?.ml ?? 0;
export async function undoWater(day: string) {
  await db.runAsync('DELETE FROM water_logs WHERE id = (SELECT id FROM water_logs WHERE day = ? ORDER BY logged_at DESC LIMIT 1)', day);
}
export const moveLog = (id: string, meal: Meal) => db.runAsync('UPDATE food_logs SET meal = ? WHERE id = ?', meal, id);

/** Set (or clear with null) this entry's own macros. */
export const setLogMacros = (id: string, o: { kcal: number; protein: number; carbs: number; fat: number } | null) =>
  db.runAsync('UPDATE food_logs SET o_kcal = ?, o_protein = ?, o_carbs = ?, o_fat = ? WHERE id = ?',
    o?.kcal ?? null, o?.protein ?? null, o?.carbs ?? null, o?.fat ?? null, id);

/** Log the same food again (same amount and any per-entry macros) to a meal/day. */
export async function logAgain(l: LogRow, meal: Meal, day: string) {
  await db.runAsync(
    'INSERT INTO food_logs (id, food_id, meal, grams, day, logged_at, o_kcal, o_protein, o_carbs, o_fat) VALUES (?,?,?,?,?,?,?,?,?,?)',
    uuid(), l.id, meal, l.grams, day, now(), l.o_kcal, l.o_protein, l.o_carbs, l.o_fat,
  );
  buzz();
}

/** Recently logged foods (distinct), with the amount used last time, for one-tap re-adding. */
export const recentFoods = (limit = 12) =>
  db.getAllAsync<Food & { last_grams: number }>(
    `SELECT f.*, (SELECT l2.grams FROM food_logs l2 WHERE l2.food_id = f.id ORDER BY l2.logged_at DESC LIMIT 1) AS last_grams
     FROM foods f JOIN (SELECT food_id, MAX(logged_at) AS t FROM food_logs GROUP BY food_id) r ON r.food_id = f.id
     ORDER BY r.t DESC LIMIT ?`, limit,
  );

/** Your own foods: custom entries, home recipes and saved drinks. */
export const myFoods = () => db.getAllAsync<Food>('SELECT * FROM foods WHERE is_custom = 1 ORDER BY updated_at DESC LIMIT 50');
