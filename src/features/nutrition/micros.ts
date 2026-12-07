// Micronutrients stored per 100 g on foods. NULL = unknown (never treated as zero).
// Targets: NIH Office of Dietary Supplements RDAs/AIs for adults 19-50; "limit" rows are upper guidance
// (sodium: Dietary Guidelines for Americans; sugar & saturated fat: <10 % of calories, WHO/DGA).

export type MicroKey =
  | 'sugar' | 'sat_fat' | 'cholesterol_mg' | 'sodium_mg' | 'potassium_mg' | 'calcium_mg' | 'iron_mg'
  | 'magnesium_mg' | 'zinc_mg' | 'vit_a_ug' | 'vit_c_mg' | 'vit_d_ug' | 'vit_b12_ug' | 'folate_ug';

type Sex = 'male' | 'female' | null;
// limit = stay under it; infoOnly = shown without a pass/fail colour (no strict evidence-based cap)
export type Micro = {
  k: MicroKey; label: string; unit: string; limit?: boolean; infoOnly?: boolean; info: string;
  target: (sex: Sex, kcal: number) => number;
};

const bySex = (m: number, f: number) => (sex: Sex) => (sex === 'female' ? f : m);

export const MICROS: Micro[] = [
  { k: 'sugar', label: 'Sugar', unit: 'g', limit: true, target: (_, kcal) => Math.round((kcal * 0.1) / 4),
    info: 'Includes natural sugar in fruit and milk. The WHO limit (<10% of calories) is about added sugar; sugar from whole fruit and milk is not a concern.' },
  { k: 'sat_fat', label: 'Saturated fat', unit: 'g', limit: true, target: (_, kcal) => Math.round((kcal * 0.1) / 9),
    info: 'Keep under ~10% of calories. It is the main diet driver of LDL ("bad") cholesterol. Big sources: ghee, butter, cheese, fatty meat, coconut oil.' },
  { k: 'cholesterol_mg', label: 'Cholesterol', unit: 'mg', infoOnly: true, target: () => 300,
    info: 'Shown for information only. The old 300 mg/day cap was dropped by the US Dietary Guidelines in 2015: for most people, cholesterol in food (an egg has ~186 mg) raises blood cholesterol far less than saturated fat does. If you have high LDL or diabetes, ask your doctor.' },
  { k: 'sodium_mg', label: 'Sodium', unit: 'mg', limit: true, target: () => 2300,
    info: 'Upper limit 2,300 mg (about 1 teaspoon of salt). Too much raises blood pressure. Packaged food, pickles and namkeen add up fast. Long sweaty runs raise your needs.' },
  { k: 'potassium_mg', label: 'Potassium', unit: 'mg', target: bySex(3400, 2600),
    info: 'Balances sodium, supports muscles and healthy blood pressure. Sources: banana, potato, dal, curd, spinach, coconut water.' },
  { k: 'calcium_mg', label: 'Calcium', unit: 'mg', target: () => 1000,
    info: 'Bones and muscle contraction. Sources: milk, curd, paneer, ragi, sesame, tofu.' },
  { k: 'iron_mg', label: 'Iron', unit: 'mg', target: bySex(8, 18),
    info: 'Carries oxygen in your blood, so low iron hurts running. Women need more. Plant iron absorbs better with vitamin C (lemon, amla).' },
  { k: 'magnesium_mg', label: 'Magnesium', unit: 'mg', target: bySex(400, 310),
    info: 'Muscle and nerve function, energy and sleep. Sources: nuts, seeds, whole grains, dal, dark chocolate.' },
  { k: 'zinc_mg', label: 'Zinc', unit: 'mg', target: bySex(11, 8),
    info: 'Immunity, recovery and hormone health. Sources: meat, eggs, legumes, pumpkin seeds.' },
  { k: 'vit_a_ug', label: 'Vitamin A', unit: 'µg', target: bySex(900, 700),
    info: 'Vision, skin and immunity. Sources: carrot, sweet potato, spinach, mango, eggs, milk.' },
  { k: 'vit_c_mg', label: 'Vitamin C', unit: 'mg', target: bySex(90, 75),
    info: 'Immunity and collagen, and it helps you absorb iron. Sources: amla, guava, orange, tomato, capsicum.' },
  { k: 'vit_d_ug', label: 'Vitamin D', unit: 'µg', target: () => 15,
    info: 'Bones and muscle. Few foods contain it; you mostly make it from sunlight, so food logs usually look low. Deficiency is common in India; a blood test tells you for sure.' },
  { k: 'vit_b12_ug', label: 'Vitamin B12', unit: 'µg', target: () => 2.4,
    info: 'Nerves and red blood cells. Found only in animal foods (eggs, milk, curd, meat) or fortified foods; vegetarians often fall short.' },
  { k: 'folate_ug', label: 'Folate', unit: 'µg', target: () => 400,
    info: 'Cell growth and red blood cells. Sources: leafy greens, dal, chickpeas, rajma.' },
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
