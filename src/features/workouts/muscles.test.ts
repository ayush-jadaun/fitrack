// Run: node src/features/workouts/muscles.test.ts
import assert from 'node:assert/strict';
import { level, muscleLoad, toGroups } from './muscles.ts';

assert.deepEqual(toGroups('Chest, Front delts, Triceps (long head)'), ['chest', 'front_delts', 'triceps']);
assert.deepEqual(toGroups('Rear delts, Rotator cuff'), ['rear_delts', 'rotator_cuff']);
assert.deepEqual(toGroups('Shoulders, Upper chest, Glute medius, Brachialis'), ['front_delts', 'side_delts', 'upper_chest', 'glute_med', 'brachialis']);
assert.deepEqual(toGroups('Inner thigh (adductors), Calves (soleus), Full body'), ['adductors', 'soleus']);

const now = Date.UTC(2026, 11, 8);
const ex = [{ id: 'bench', primary_muscles: 'Chest', secondary_muscles: 'Triceps, Front delts' }];
const sets = Array.from({ length: 40 }, () => ({ exercise_id: 'bench', start_time: now - 86_400_000 }));
sets.push({ exercise_id: 'bench', start_time: now - 60 * 86_400_000 }); // too old
const l = muscleLoad(sets, ex, 4, now);
assert.equal(l.chest.perWeek, 10);
assert.equal(l.triceps.perWeek, 5);
assert.equal(l.lats.perWeek, 0);
assert.equal(level(l.chest.perWeek), 'good');
assert.equal(level(l.triceps.perWeek), 'building');
assert.equal(level(0), 'none');
console.log('muscles.test: all passed');
