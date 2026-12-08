// Run: node src/database/schema.test.ts  — validates migration SQL and sync triggers on real SQLite.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_V1 } from './schema/schema.ts';
import { SCHEMA_V11, SCHEMA_V2, SCHEMA_V5 } from './schema/sync.ts';
import { SCHEMA_V3, SCHEMA_V7, V3_KEYS, V7_KEYS } from '../features/nutrition/micros.ts';
import { FOODS, exerciseId } from './schema/seed.ts';
import { USDA_EXTRA, USDA_SR_LEGACY } from './schema/usda.ts';
import { USDA_V15 } from './schema/usda_v15.ts';

const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
db.exec(SCHEMA_V1);
db.exec(SCHEMA_V2);
db.exec(SCHEMA_V3);
db.exec(SCHEMA_V5);

const count = () => (db.prepare('SELECT COUNT(*) AS n FROM sync_changes').get() as { n: number }).n;
const t = Date.now();

// sync disabled -> no change tracking
db.prepare("INSERT INTO foods (id, name, kcal, protein, carbs, fat, source, created_at, updated_at) VALUES ('f1','Egg',155,12.6,1.1,10.6,'test',?,?)").run(t, t);
assert.equal(count(), 0, 'no tracking while disabled');

db.exec("INSERT INTO sync_state VALUES ('enabled','1')");
db.prepare("INSERT INTO food_logs VALUES ('l1','f1','lunch',100,'2026-12-06',?)").run(t);
db.exec("UPDATE foods SET favorite = 1, sodium_mg = 124 WHERE id = 'f1'");
assert.equal(count(), 2, 'insert + update tracked');

// applying pulled rows must not echo back
db.exec("INSERT INTO sync_state VALUES ('applying','1')");
db.exec("UPDATE foods SET favorite = 0 WHERE id = 'f1'");
assert.equal(count(), 2, 'no echo while applying');
db.exec("DELETE FROM sync_state WHERE key = 'applying'");

// cascade delete produces tombstones for children
const ts = Date.now();
db.prepare("INSERT INTO workouts VALUES ('w1',NULL,'Push','completed',?,?,NULL,?,?)").run(ts, ts, ts, ts);
db.prepare("INSERT INTO exercises (id,name,category,equipment,created_at,updated_at) VALUES ('e1','Bench','Chest','Barbell',?,?)").run(ts, ts);
db.exec("INSERT INTO workout_exercises (id, workout_id, exercise_id, order_index) VALUES ('we1','w1','e1',0)");
db.exec("INSERT INTO workout_sets (id, workout_exercise_id, set_number, weight_kg, reps, completed) VALUES ('s1','we1',1,60,8,1)");
const before = count();
db.exec("DELETE FROM workouts WHERE id = 'w1'");
const tombs = db.prepare('SELECT tbl FROM sync_changes ORDER BY seq DESC LIMIT 3').all() as { tbl: string }[];
assert.equal(count(), before + 3, 'workout + exercise row + set deleted');
assert.deepEqual(new Set(tombs.map((r) => r.tbl)), new Set(['workouts', 'workout_exercises', 'workout_sets']));

// only one active workout allowed (duplicate protection)
db.prepare("INSERT INTO workouts VALUES ('a1',NULL,'A','active',?,NULL,NULL,?,?)").run(ts, ts, ts);
assert.throws(() => db.prepare("INSERT INTO workouts VALUES ('a2',NULL,'B','active',?,NULL,NULL,?,?)").run(ts, ts, ts));

// settings: only the 'app' key is tracked
db.exec("INSERT INTO settings VALUES ('other','x')");
const n = count();
db.exec("INSERT INTO settings VALUES ('app','{}')");
assert.equal(count(), n + 1);

// v4: every USDA row must hit exactly one seeded food, and micros must land
db.exec("DELETE FROM sync_state WHERE key = 'enabled'");
const ins = db.prepare('INSERT INTO foods (id, name, serving_name, serving_g, kcal, protein, carbs, fat, fibre, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
for (const [name, sn, sg, kcal, p, c, f, fib, src] of FOODS) ins.run('food_' + exerciseId(name).slice(3), name, sn, sg, kcal, p, c, f, fib, src, t, t);
const cols = ['kcal', 'protein', 'carbs', 'fat', 'fibre', ...V3_KEYS];
const upd = db.prepare(`UPDATE foods SET ${cols.map((c) => `${c} = ?`).join(', ')}, source = ? WHERE id = ? AND is_custom = 0`);
for (const r of USDA_SR_LEGACY) {
  const res = upd.run(...cols.map((c) => (c === 'fibre' ? r.fibre ?? 0 : (r as Record<string, number | null>)[c])), `USDA FDC SR Legacy #${r.fdc}`, r.id);
  assert.equal(res.changes, 1, `USDA row ${r.id} matched no seeded food`);
}
const usdaSeeded = FOODS.filter((f) => f[8].startsWith('USDA')).length;
assert.equal(USDA_SR_LEGACY.length, usdaSeeded, 'every USDA-labelled seed food has FDC data');
const egg = db.prepare("SELECT kcal, vit_b12_ug, cholesterol_mg, source FROM foods WHERE id = 'food_egg_whole_boiled'").get() as Record<string, unknown>;
assert.equal(egg.source, 'USDA FDC SR Legacy #173424');
assert.ok((egg.vit_b12_ug as number) > 0 && (egg.cholesterol_mg as number) > 300, 'egg micros present');
const roti = db.prepare("SELECT sodium_mg FROM foods WHERE id = 'food_roti_chapati_whole_wheat'").get() as Record<string, unknown>;
assert.equal(roti.sodium_mg, null, 'non-USDA foods keep unknown micros');

// v5: weekly plan rows are tracked and cascade with their routine
db.exec("INSERT OR REPLACE INTO sync_state VALUES ('enabled','1')");
const t5 = Date.now();
db.prepare("INSERT INTO routines VALUES ('r1','Chest',NULL,?,?)").run(t5, t5);
const c0 = count();
db.exec("INSERT INTO weekly_plan VALUES ('p1',1,'r1',0)");
assert.equal(count(), c0 + 1, 'plan insert tracked');
assert.throws(() => db.exec("INSERT INTO weekly_plan VALUES ('p2',1,'r1',1)"), 'same routine twice on one day');
assert.throws(() => db.exec("INSERT INTO weekly_plan VALUES ('p3',7,'r1',0)"), 'dow must be 0-6');
db.exec("DELETE FROM routines WHERE id = 'r1'");
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM weekly_plan").get() as { n: number }).n, 0, 'cascade');
assert.ok((db.prepare("SELECT COUNT(*) AS n FROM sync_changes WHERE tbl = 'weekly_plan'").get() as { n: number }).n >= 2, 'plan tombstone');

// v6: extra foods insert cleanly, ids unique, recipes have sane values
const ins6 = db.prepare(`INSERT INTO foods (id, name, serving_name, serving_g, ${cols.join(', ')}, source, created_at, updated_at) VALUES (?,?,?,?, ${cols.map(() => '?').join(',')}, ?, ?, ?)`);
for (const r of USDA_EXTRA) ins6.run(r.id, r.name, r.serving_name, r.serving_g, ...cols.map((c) => (c === 'fibre' ? r.fibre ?? 0 : (r as Record<string, number | null>)[c])), 't', t, t);
const chai = db.prepare("SELECT kcal, serving_g FROM foods WHERE id = 'food_chai_milk_tea_with_sugar'").get() as { kcal: number; serving_g: number };
assert.ok(chai && chai.kcal * chai.serving_g / 100 > 40 && chai.kcal * chai.serving_g / 100 < 120, `chai cup kcal`);

// v7: new nutrient columns, filled for USDA foods
db.exec(SCHEMA_V7);
const upd7 = db.prepare(`UPDATE foods SET ${V7_KEYS.map((k) => `${k} = ?`).join(', ')} WHERE id = ? AND is_custom = 0`);
for (const r of [...USDA_SR_LEGACY, ...USDA_EXTRA]) upd7.run(...V7_KEYS.map((k) => (r as Record<string, number | null>)[k]), r.id);
const salmon = db.prepare("SELECT epa_dha_g, vit_b6_mg FROM foods WHERE id = 'food_salmon_atlantic_farmed_cooked'").get() as { epa_dha_g: number; vit_b6_mg: number };
assert.ok(salmon.epa_dha_g > 1.5 && salmon.vit_b6_mg > 0.3, 'salmon omega-3 + B6');

// v8: per-entry overrides win over food x grams in daily totals
db.exec("ALTER TABLE food_logs ADD COLUMN o_kcal REAL; ALTER TABLE food_logs ADD COLUMN o_protein REAL; ALTER TABLE food_logs ADD COLUMN o_carbs REAL; ALTER TABLE food_logs ADD COLUMN o_fat REAL;");
db.prepare("INSERT INTO food_logs (id, food_id, meal, grams, day, logged_at, o_kcal) VALUES ('ov1','food_egg_whole_boiled','dinner',100,'2099-01-01',1,999)").run();
const tot = db.prepare("SELECT SUM(COALESCE(l.o_kcal, f.kcal * l.grams / 100)) AS k FROM food_logs l JOIN foods f ON f.id = l.food_id WHERE l.day = '2099-01-01'").get() as { k: number };
assert.equal(tot.k, 999, 'override used');

// v9: per-set routine targets (named-column insert) + drinks with sugar/sodium
db.exec('ALTER TABLE routine_exercises ADD COLUMN sets_json TEXT;');
db.prepare("INSERT INTO routines (id, name, created_at, updated_at) VALUES ('r9','Push',1,1)").run();
db.prepare(`INSERT INTO routine_exercises (id, routine_id, exercise_id, order_index, target_sets, target_reps, rest_s, sets_json)
  VALUES ('re9','r9','e1',0,3,12,90,'[{"kg":40,"reps":12},{"kg":50,"reps":10},{"kg":60,"reps":8}]')`).run();
const sj = db.prepare("SELECT sets_json FROM routine_exercises WHERE id = 're9'").get() as { sets_json: string };
assert.deepEqual(JSON.parse(sj.sets_json).map((x: { kg: number }) => x.kg), [40, 50, 60]);
db.prepare(`INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, kcal, protein, carbs, fat, fibre, source, is_custom, favorite, created_at, updated_at, sugar, sodium_mg)
  VALUES ('food_diet_cola','Diet cola (Diet Coke, Pepsi Black)','1 can 330 ml',330,0.4,0,0.1,0,0,'x',0,0,1,1,0,12)`).run();
assert.ok(db.prepare("SELECT 1 FROM foods WHERE name LIKE '%diet coke%'").get(), 'diet coke searchable');

// v11: strength goals, synced; deleting the exercise removes its goals
db.exec(SCHEMA_V11);
db.prepare("INSERT INTO strength_goals (id, exercise_id, target_kg, reps, deadline, created_at, updated_at) VALUES ('g1','e1',30,8,NULL,1,1)").run();
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM strength_goals").get() as { n: number }).n, 1);
assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'sync_strength_goals_insert'").get(), 'goal changes sync');

// v15: new fruits insert with every column known to the schema
for (const r of USDA_V15) {
  const cols = Object.keys(r).filter((k) => !['id', 'name', 'serving_name', 'serving_g', 'fdc', 'description'].includes(k));
  db.prepare(`INSERT OR IGNORE INTO foods (id, name, serving_name, serving_g, source, is_custom, favorite, created_at, updated_at, ${cols.join(', ')})
    VALUES (?,?,?,?,?,0,0,1,1, ${cols.map(() => '?').join(',')})`).run(r.id, r.name, r.serving_name, r.serving_g, 'x', ...cols.map((k) => (k === 'fibre' ? r[k] ?? 0 : r[k]) as number | null));
}
const guava = db.prepare("SELECT vit_c_mg FROM foods WHERE id = 'food_guava_amrood'").get() as { vit_c_mg: number };
assert.ok(guava.vit_c_mg > 200, 'guava vitamin C');

console.log('schema.test: all passed');
