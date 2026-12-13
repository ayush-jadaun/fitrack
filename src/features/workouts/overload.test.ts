import assert from 'node:assert/strict';
import { overloadHint } from './overload.ts';

const s = (weight_kg: number, reps: number) => ({ weight_kg, reps });

// hit the top on every set -> barbell +2.5 kg, same reps
let h = overloadHint([s(60, 8), s(60, 8), s(60, 8)], { equipment: 'Barbell', unit: 'kg', topReps: 8 })!;
assert.equal(h.kg, 62.5);
assert.equal(h.reps, 8);
assert.equal(h.label, 'Last 60 kg × 8 → try 62.5 kg × 8');

// missed the top on one set -> same weight, +1 rep
h = overloadHint([s(60, 8), s(60, 7)], { equipment: 'Barbell', unit: 'kg', topReps: 8 })!;
assert.equal(h.kg, 60);
assert.equal(h.reps, 9);

// dumbbell increments by 2 kg
h = overloadHint([s(20, 12), s(20, 12)], { equipment: 'Dumbbell', unit: 'kg', topReps: 12 })!;
assert.equal(h.kg, 22);

// no plan: the top set's reps are the target, so matching it everywhere counts as hitting the top
h = overloadHint([s(40, 10), s(40, 10)], { equipment: 'Machine', unit: 'kg', topReps: null })!;
assert.equal(h.kg, 42.5);

// pounds: +5 lb snapped to the plate grid, stored back in kg
h = overloadHint([s(100 * 0.45359237, 5)], { equipment: 'Barbell', unit: 'lb', topReps: 5 })!;
assert.equal(h.label, 'Last 100 lb × 5 → try 105 lb × 5');
assert.ok(Math.abs(h.kg - 105 * 0.45359237) < 1e-9);

// bodyweight: reps only
h = overloadHint([s(0, 12), s(0, 10)], { equipment: 'Bodyweight', unit: 'kg', topReps: 12 })!;
assert.equal(h.kg, 0);
assert.equal(h.reps, 13);
assert.equal(h.label, 'Last 12 reps → try 13');

// top set = heaviest, ties broken by reps; empty history -> no hint
h = overloadHint([s(50, 10), s(55, 6), s(55, 7)], { equipment: 'Barbell', unit: 'kg', topReps: 10 })!;
assert.equal(h.lastKg, 55);
assert.equal(h.lastReps, 7);
assert.equal(h.reps, 8);
assert.equal(overloadHint([], { equipment: 'Barbell', unit: 'kg', topReps: 8 }), null);

console.log('overload.test: all passed');
