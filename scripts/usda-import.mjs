#!/usr/bin/env node
// Generates src/database/schema/usda.ts from the USDA FoodData Central "SR Legacy" CSV release.
//
//   1. Download https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
//   2. Unzip it anywhere
//   3. node scripts/usda-import.mjs <path-to-unzipped-folder>
//
// Each built-in food is pinned to one FDC ID (chosen by hand, see MAP) so values are traceable.
// Missing nutrients stay null (= unknown), never 0.
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: node scripts/usda-import.mjs <sr-legacy-csv-folder>'); process.exit(1); }

// our seed food name -> FDC ID (SR Legacy)
const MAP = {
  'Egg, whole, boiled': 173424,
  'Egg white, raw': 172183,
  'Chicken breast, skinless, cooked': 171477,
  'Chicken breast, skinless, raw': 171077,
  'Chicken wings, with skin, roasted': 173630,
  'Chicken thigh, skinless, roasted': 172388,
  'Goat / mutton, roasted': 175304,
  'Salmon, Atlantic farmed, cooked': 175168,
  'Tuna, light, canned in water': 173709,
  'Tofu, firm': 172475,           // raw firm, calcium sulfate (not the softer nigari entry 172448)
  'Curd / dahi, whole milk': 171284,
  'Greek yogurt, nonfat': 170894,
  'Cottage cheese, 2% fat': 172182,
  'Cheddar cheese': 173414,
  'Milk, whole': 172217,            // unfortified (typical Indian loose/pouch milk)
  'Milk, skim': 173432,             // unfortified
  'Rice, white, cooked': 168878,
  'Rice, brown, cooked': 169704,
  'Lentils / dal, boiled, plain': 172421,
  'Moong (mung beans), boiled': 174257,
  'Moong sprouts': 169957,
  'Chickpeas / chole, boiled': 173757,
  'Kidney beans / rajma, boiled': 173740,
  'Oats, rolled, dry': 173904,
  'Quinoa, cooked': 168917,
  'Bread, white': 174924,
  'Bread, whole wheat': 172688,
  'Pasta, cooked': 169737,
  'Potato, boiled': 170440,
  'Sweet potato, baked': 168483,
  'Sweet corn, boiled': 169999,
  'Green peas, boiled': 170420,
  'Spinach, raw': 168462,
  'Broccoli, raw': 170379,
  'Mushrooms, raw': 169251,
  'Onion, raw': 170000,
  'Tomato, raw': 170457,
  'Cucumber, raw': 168409,
  'Carrot, raw': 170393,
  'Banana': 173944,
  'Apple': 171688,
  'Orange': 169097,
  'Mango': 169910,
  'Papaya': 169926,
  'Grapes': 174683,
  'Watermelon': 167765,
  'Avocado': 171705,
  'Coconut water': 170174,
  'Almonds': 170567,
  'Peanuts': 172430,
  'Peanut butter': 174266,
  'Ghee': 173412,
  'Butter': 173410,
  'Olive oil': 171413,
  'Honey': 169640,
  'Sugar': 169655,
  'Dark chocolate, 70-85%': 170273,
  'Cola, regular': 174852,
};

// New foods added after v1 (inserted by migration v6). Either one FDC food, or a recipe made of FDC
// ingredients [fdc, grams] (water = fdc 0, no nutrients). Recipe values are computed per 100 g of the mix.
const EXTRA = [
  { name: 'Bread, brown / wheat (maida + wheat)', serving_name: '1 slice', serving_g: 28, fdc: 172686 },
  { name: 'Bread, multigrain', serving_name: '1 slice', serving_g: 28, fdc: 168013 },
  { name: 'Naan, plain', serving_name: '1 naan', serving_g: 90, fdc: 171845 },
  { name: 'Milk, double toned (~1.5-2% fat)', serving_name: '1 glass', serving_g: 250, fdc: 172205 },
  { name: 'Milk, full cream / buffalo (6-7% fat)', serving_name: '1 glass', serving_g: 250, fdc: 171280 },
  { name: 'Coffee, black (brewed)', serving_name: '1 cup', serving_g: 240, fdc: 171890 },
  { name: 'Coffee, instant powder', serving_name: '1 tsp', serving_g: 2, fdc: 171893 },
  { name: 'Tea, black (no milk)', serving_name: '1 cup', serving_g: 240, fdc: 173227 },
  { name: 'Chai (milk tea with sugar)', serving_name: '1 cup', serving_g: 150, recipe: [[173227, 80], [172217, 60], [169655, 8]] },
  { name: 'Coffee with milk and sugar', serving_name: '1 cup', serving_g: 150, recipe: [[171893, 2], [0, 60], [172217, 80], [169655, 8]] },
  { name: 'Chai, no sugar', serving_name: '1 cup', serving_g: 140, recipe: [[173227, 80], [172217, 60]] },
];

// FDC nutrient IDs (verified against nutrient.csv of this release)
const N = {
  kcal: [1008], protein: [1003], carbs: [1005], fat: [1004], fibre: [1079],
  sugar: [2000, 1063], sat_fat: [1258], cholesterol_mg: [1253], sodium_mg: [1093], potassium_mg: [1092],
  calcium_mg: [1087], iron_mg: [1089], magnesium_mg: [1090], zinc_mg: [1095], vit_a_ug: [1106],
  vit_c_mg: [1162], vit_d_ug: [1114], vit_b12_ug: [1178], folate_ug: [1190],
  // added for migration v7
  thiamin_mg: [1165], riboflavin_mg: [1166], niacin_mg: [1167], vit_b6_mg: [1175], vit_e_mg: [1109], vit_k_ug: [1185],
  phosphorus_mg: [1091], selenium_ug: [1103], copper_mg: [1098], manganese_mg: [1101],
  omega3_ala_g: [1404, 1270], // 18:3 n-3 when reported, else total 18:3 (mostly ALA)
  epa: [1278], dha: [1272],   // combined into epa_dha_g below
};
const wantIds = new Set(Object.values(N).flat());
const wantFdc = new Set([...Object.values(MAP), ...EXTRA.flatMap((e) => (e.recipe ? e.recipe.map((r) => r[0]) : [e.fdc])).filter(Boolean)]);

const parse = (line) => line.slice(1, -1).split('","'); // FDC CSVs quote every field

const desc = new Map();
for (const line of readFileSync(join(dir, 'food.csv'), 'utf8').split('\n').slice(1)) {
  if (!line.trim()) continue;
  const [fdc, , d] = parse(line.trim());
  if (wantFdc.has(+fdc)) desc.set(+fdc, d);
}

const amounts = new Map(); // fdc -> Map(nutrientId -> amount)
const rl = createInterface({ input: createReadStream(join(dir, 'food_nutrient.csv')) });
let header = true;
for await (const line of rl) {
  if (header) { header = false; continue; }
  const [, fdc, nid, amount] = parse(line.trim());
  if (!wantFdc.has(+fdc) || !wantIds.has(+nid) || amount === '') continue;
  if (!amounts.has(+fdc)) amounts.set(+fdc, new Map());
  amounts.get(+fdc).set(+nid, +amount);
}

const slug = (name) => 'food_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/_$/, '');
const rows = [];
const problems = [];
for (const [name, fdc] of Object.entries(MAP)) {
  const a = amounts.get(fdc);
  if (!desc.has(fdc) || !a) { problems.push(`${name}: FDC ${fdc} not found`); continue; }
  const v = {};
  for (const [k, ids] of Object.entries(N)) {
    const hit = ids.find((id) => a.has(id));
    v[k] = hit == null ? null : a.get(hit);
  }
  for (const k of ['kcal', 'protein', 'carbs', 'fat']) if (v[k] == null) problems.push(`${name}: missing ${k}`);
  rows.push({ id: slug(name), fdc, description: desc.get(fdc), ...v });
}

const valuesFor = (fdc) => {
  const a = amounts.get(fdc);
  if (!a) return null;
  const v = {};
  for (const [k, ids] of Object.entries(N)) { const hit = ids.find((id) => a.has(id)); v[k] = hit == null ? null : a.get(hit); }
  return v;
};
const extraRows = EXTRA.map((e) => {
  if (!e.recipe) {
    const v = valuesFor(e.fdc);
    if (!v || !desc.has(e.fdc)) { problems.push(`${e.name}: FDC ${e.fdc} not found`); return null; }
    return { id: slug(e.name), name: e.name, serving_name: e.serving_name, serving_g: e.serving_g, fdc: e.fdc, description: desc.get(e.fdc), ...v };
  }
  const total = e.recipe.reduce((s, [, g]) => s + g, 0);
  const v = {};
  for (const k of Object.keys(N)) {
    let sum = 0, known = true;
    for (const [fdc, g] of e.recipe) {
      if (!fdc) continue; // water adds weight, no nutrients
      const x = valuesFor(fdc)?.[k];
      if (x == null) { known = false; break; }
      sum += (x * g) / 100;
    }
    v[k] = known ? Math.round((sum / total) * 100 * 1000) / 1000 : null;
  }
  return {
    id: slug(e.name), name: e.name, serving_name: e.serving_name, serving_g: e.serving_g, fdc: 0,
    description: 'Recipe: ' + e.recipe.map(([fdc, g]) => `${g} g ${fdc ? desc.get(fdc) : 'water'}`).join(' + '), ...v,
  };
});
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }

// EPA + DHA combined; unknown only if neither is reported
for (const r of [...rows, ...extraRows]) {
  r.epa_dha_g = r.epa == null && r.dha == null ? null : (r.epa ?? 0) + (r.dha ?? 0);
  delete r.epa; delete r.dha;
}

const out = `// GENERATED by scripts/usda-import.mjs from USDA FoodData Central SR Legacy (April 2018 release).
// Values per 100 g. null = nutrient not reported by USDA for that food. Do not edit by hand.
export type UsdaRow = {
  id: string; fdc: number; description: string;
  kcal: number; protein: number; carbs: number; fat: number; fibre: number | null;
  sugar: number | null; sat_fat: number | null; cholesterol_mg: number | null; sodium_mg: number | null;
  potassium_mg: number | null; calcium_mg: number | null; iron_mg: number | null; magnesium_mg: number | null;
  zinc_mg: number | null; vit_a_ug: number | null; vit_c_mg: number | null; vit_d_ug: number | null;
  vit_b12_ug: number | null; folate_ug: number | null;
  thiamin_mg: number | null; riboflavin_mg: number | null; niacin_mg: number | null; vit_b6_mg: number | null;
  vit_e_mg: number | null; vit_k_ug: number | null; phosphorus_mg: number | null; selenium_ug: number | null;
  copper_mg: number | null; manganese_mg: number | null; omega3_ala_g: number | null; epa_dha_g: number | null;
};
export const USDA_SR_LEGACY: UsdaRow[] = ${JSON.stringify(rows, null, 1)};

/** Foods added after v1, inserted by migration v6. */
export const USDA_EXTRA: (UsdaRow & { name: string; serving_name: string; serving_g: number })[] = ${JSON.stringify(extraRows, null, 1)};
`;
writeFileSync(new URL('../src/database/schema/usda.ts', import.meta.url), out);
console.log(`wrote ${rows.length} foods`);
