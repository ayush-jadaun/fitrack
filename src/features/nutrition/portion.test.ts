import assert from 'node:assert/strict';
import { frac, portion } from './portion.ts';

assert.equal(frac(0.5), '½');
assert.equal(frac(1.5), '1½');
assert.equal(frac(2), '2');
assert.equal(portion(150, 150, '1 katori'), '1 katori');
assert.equal(portion(225, 150, '1 katori'), '1½ katori');
assert.equal(portion(75, 150, '1 katori'), '½ katori');
assert.equal(portion(480, 240, '1 cup diced'), '2 cup diced');
assert.equal(portion(130, 100, '100 g'), '130 g');
assert.equal(portion(170, 150, '1 katori'), '170 g');
console.log('portion.test: all passed');
