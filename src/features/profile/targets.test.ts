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
// 1673.75 * 1.55 = 2594 TDEE
assert.ok(Math.abs(k.tdee - 2594.3) < 1, `tdee ${k.tdee}`);
assert.equal(k.kcal, 2600);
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

console.log('targets.test: all passed', { tdee: Math.round(k.tdee), kcal: k.kcal, protein: k.protein, water: k.waterMl });
