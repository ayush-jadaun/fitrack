// Micronutrients stored per 100 g on foods. NULL = unknown (never treated as zero).
// Targets: NIH Office of Dietary Supplements RDAs/AIs for adults 19-50; "limit" rows are upper guidance
// (sodium: Dietary Guidelines for Americans; sugar & saturated fat: <10 % of calories, WHO/DGA).

export type MicroKey =
  | 'sugar' | 'sat_fat' | 'cholesterol_mg' | 'sodium_mg' | 'potassium_mg' | 'calcium_mg' | 'iron_mg'
  | 'magnesium_mg' | 'zinc_mg' | 'vit_a_ug' | 'vit_c_mg' | 'vit_d_ug' | 'vit_b12_ug' | 'folate_ug';

type Sex = 'male' | 'female' | null;
export type Micro = { k: MicroKey; label: string; unit: string; limit?: boolean; target: (sex: Sex, kcal: number) => number };

const bySex = (m: number, f: number) => (sex: Sex) => (sex === 'female' ? f : m);

export const MICROS: Micro[] = [
  { k: 'sugar', label: 'Sugar', unit: 'g', limit: true, target: (_, kcal) => Math.round((kcal * 0.1) / 4) },
  { k: 'sat_fat', label: 'Saturated fat', unit: 'g', limit: true, target: (_, kcal) => Math.round((kcal * 0.1) / 9) },
  { k: 'cholesterol_mg', label: 'Cholesterol', unit: 'mg', limit: true, target: () => 300 },
  { k: 'sodium_mg', label: 'Sodium', unit: 'mg', limit: true, target: () => 2300 },
  { k: 'potassium_mg', label: 'Potassium', unit: 'mg', target: bySex(3400, 2600) },
  { k: 'calcium_mg', label: 'Calcium', unit: 'mg', target: () => 1000 },
  { k: 'iron_mg', label: 'Iron', unit: 'mg', target: bySex(8, 18) },
  { k: 'magnesium_mg', label: 'Magnesium', unit: 'mg', target: bySex(400, 310) },
  { k: 'zinc_mg', label: 'Zinc', unit: 'mg', target: bySex(11, 8) },
  { k: 'vit_a_ug', label: 'Vitamin A', unit: 'µg', target: bySex(900, 700) },
  { k: 'vit_c_mg', label: 'Vitamin C', unit: 'mg', target: bySex(90, 75) },
  { k: 'vit_d_ug', label: 'Vitamin D', unit: 'µg', target: () => 15 },
  { k: 'vit_b12_ug', label: 'Vitamin B12', unit: 'µg', target: () => 2.4 },
  { k: 'folate_ug', label: 'Folate', unit: 'µg', target: () => 400 },
];

export const SCHEMA_V3 = MICROS.map((m) => `ALTER TABLE foods ADD COLUMN ${m.k} REAL;`).join('\n');

export type MicroValues = Partial<Record<MicroKey, number | null>>;

/** Sum micros over logged items (grams + per-100 g values). Unknown values are skipped and reported via `known`. */
export function sumMicros(items: ({ grams: number; kcal: number } & MicroValues)[]) {
  const totals = {} as Record<MicroKey, number>;
  const knownKcal = {} as Record<MicroKey, number>;
  let kcal = 0;
  for (const it of items) {
    const itKcal = (it.kcal * it.grams) / 100;
    kcal += itKcal;
    for (const m of MICROS) {
      const v = it[m.k];
      if (v == null) continue;
      totals[m.k] = (totals[m.k] ?? 0) + (v * it.grams) / 100;
      knownKcal[m.k] = (knownKcal[m.k] ?? 0) + itKcal;
    }
  }
  // coverage = share of today's calories coming from foods that have this nutrient recorded
  const coverage = (k: MicroKey) => (kcal > 0 ? (knownKcal[k] ?? 0) / kcal : 0);
  return { totals, coverage };
}
