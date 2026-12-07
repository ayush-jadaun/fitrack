// Run: node src/features/profile/targets.test.ts
import assert from 'node:assert/strict';
import { bmi, bmiCategory, bmr, computeTargets } from './targets.ts';

// Mifflin-St Jeor reference: 80 kg, 180 cm, 30 y male -> 10*80 + 6.25*180 - 5*30 + 5 = 1780
assert.equal(bmr({ sex: 'male', age: 30, heightCm: 180, weightKg: 80 }), 1780);
assert.equal(bmr({ sex: 'female', age: 30, heightCm: 165, weightKg: 60 }), 600 + 1031.25 - 150 - 161);

assert.equal(Math.round(bmi(70, 175) * 10) / 10, 22.9);
assert.equal(bmiCategory(24), 'Healthy');
assert.equal(bmiCategory(24, true), 'Overweight', 'Asian cut-off 23');

const base = { sex: 'male' as const, age: 25, heightCm: 175, weightKg: 70, activity: 'moderate' as const, gymPerWeek: 4, runKmPerWeek: 10 };
const m = computeTargets({ ...base, goal: 'muscle' });
const l = computeTargets({ ...base, goal: 'lose' });
const k = computeTargets({ ...base, goal: 'maintain' });
// 1673.75 * 1.4 (daily life) + gym 4*2.5*70/7 (100) + run 10*0.9*70/7 (90) = 2533.25
assert.ok(Math.abs(k.tdee - 2533.25) < 0.01, `tdee ${k.tdee}`);
assert.ok(Math.abs(k.exerciseKcal - 190) < 0.01, `exercise ${k.exerciseKcal}`);
assert.equal(k.kcal, 2550);
assert.ok(m.kcal > k.kcal && l.kcal < k.kcal, 'surplus / deficit direction');
assert.equal(m.protein, 125, '1.8 g/kg * 70 = 126 -> 125');
assert.equal(l.protein, 140, '2.0 g/kg');
// macros add back up to ~calories
for (const t of [m, l, k]) assert.ok(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal) <= 40, `macro sum ${t.kcal}`);
assert.equal(k.fibre, 36);
assert.ok(k.waterMl >= 2500 && k.waterMl <= 3000, `water ${k.waterMl}`);

// obese profile: protein uses BMI-25 reference weight, not 130 kg
const o = computeTargets({ ...base, weightKg: 130, goal: 'lose' });
assert.ok(o.protein < 2.0 * 130 && o.protein === 155, `ref protein ${o.protein}`);
// calorie floor
assert.ok(computeTargets({ ...base, sex: 'female', weightKg: 40, heightCm: 150, age: 60, activity: 'sedentary', goal: 'lose' }).kcal >= 1200);

// recomp: between lose and maintain on calories, highest protein
const r = computeTargets({ ...base, goal: 'recomp' });
assert.ok(r.kcal < k.kcal && r.kcal > l.kcal, `recomp kcal ${r.kcal}`);
assert.equal(r.protein, 155, '2.2 g/kg * 70 = 154 -> 155');

// marathon volume: more calories, carbs >= 5 g/kg, more water
const mara = computeTargets({ ...base, goal: 'fit', runKmPerWeek: 55 });
assert.ok(mara.kcal > k.kcal + 300, `marathon kcal ${mara.kcal}`);
assert.ok(mara.carbs >= 5 * 70 - 5, `marathon carbs ${mara.carbs}`);
assert.ok(mara.waterMl > k.waterMl, 'more water for more running');
// cutting while running a lot: carb floor protected even in a deficit
const cutRun = computeTargets({ ...base, goal: 'lose', runKmPerWeek: 45 });
assert.ok(cutRun.carbs >= 5 * 70 - 5 && cutRun.carbNote, `cut+run carbs ${cutRun.carbs}`);
assert.ok(cutRun.fat >= 0.6 * 70 - 5, 'fat floor respected');
for (const t of [r, mara, cutRun]) assert.ok(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal) <= 40, `macro sum ${t.kcal}`);

console.log('targets.test: all passed', { tdee: Math.round(k.tdee), kcal: k.kcal, protein: k.protein, water: k.waterMl });
