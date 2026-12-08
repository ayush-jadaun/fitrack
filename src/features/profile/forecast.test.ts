// Run: node src/features/profile/forecast.test.ts
import assert from 'node:assert/strict';
import { forecast, weightSlopePerWeek } from './forecast.ts';

const base = { sex: 'male' as const, weightKg: 80, trainingAge: 'new' as const, gymPerWeek: 4, proteinPerKg: 2 };

// 500 kcal/day deficit, no muscle change -> 3500 kcal/week -> ~0.45 kg fat/week
const noLift = forecast({ ...base, gymPerWeek: 0, dailyBalance: -500 }, 4);
assert.equal(noLift.muscleKg, 0);
assert.ok(Math.abs(noLift.fatKg - (-500 * 28) / 7700) < 1e-9, `fat ${noLift.fatKg}`);

// beginner recomp (-300/day, lifting, high protein): gains muscle AND loses fat
const recomp = forecast({ ...base, dailyBalance: -300 }, 12);
assert.ok(recomp.muscleKg > 0.5 && recomp.muscleKg < 2.5, `recomp muscle ${recomp.muscleKg}`);
assert.ok(recomp.fatKg < -2, `recomp fat ${recomp.fatKg}`);

// surplus builds more muscle than a deficit, advanced lifters gain far less than beginners
const bulk = forecast({ ...base, dailyBalance: 300 }, 12);
assert.ok(bulk.muscleKg > recomp.muscleKg);
assert.ok(forecast({ ...base, trainingAge: '3plus', dailyBalance: 300 }, 12).muscleKg < bulk.muscleKg / 3);
// low protein and low frequency are flagged and reduce gain
const lazy = forecast({ ...base, gymPerWeek: 1, proteinPerKg: 1.0, dailyBalance: 300 }, 12);
assert.ok(lazy.muscleKg < bulk.muscleKg / 4 && lazy.limits.length === 2, `lazy ${lazy.muscleKg} ${lazy.limits}`);
// women: about half the male rate
assert.ok(Math.abs(forecast({ ...base, sex: 'female', dailyBalance: 300 }, 12).muscleKg - bulk.muscleKg / 2) < 1e-9);

// slope: 0.5 kg/week loss over 4 weeks
const day = 86_400_000;
const pts = Array.from({ length: 15 }, (_, i) => ({ recorded_at: i * 2 * day, value: 80 - (0.5 * i * 2) / 7 }));
assert.ok(Math.abs((weightSlopePerWeek(pts) ?? 0) + 0.5) < 1e-6);
assert.equal(weightSlopePerWeek(pts.slice(0, 3)), null, 'too few points');

// research allowance: new lifter, BMI 27.5, 1.7 g/kg protein, -725 kcal/day -> penalty halved (0.3 -> 0.65)
const you = { sex: 'male' as const, weightKg: 81.5, trainingAge: 'new' as const, gymPerWeek: 6, proteinPerKg: 1.7, dailyBalance: -725 };
const lean = forecast(you, 4).muscleKg, over = forecast({ ...you, bmi: 27.5 }, 4).muscleKg;
assert.ok(Math.abs(over / lean - 0.65 / 0.3) < 1e-9, `recomp ratio ${over / lean}`);
assert.equal(forecast({ ...you, bmi: 27.5, proteinPerKg: 1.2 }, 4).muscleKg, forecast({ ...you, proteinPerKg: 1.2 }, 4).muscleKg, 'needs high protein');
assert.equal(forecast({ ...you, bmi: 27.5, trainingAge: '3plus' }, 4).muscleKg, forecast({ ...you, trainingAge: '3plus' }, 4).muscleKg, 'not for advanced');
console.log('you (4 wk):', over.toFixed(2), 'kg muscle;',
'forecast.test: all passed', { recompMuscle: recomp.muscleKg.toFixed(2), recompFat: recomp.fatKg.toFixed(2) });
