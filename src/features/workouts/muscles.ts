// Muscle map: which muscles you've trained, in hard sets per week. Pure (node tests).
// Range: 10–20 hard sets per muscle per week (Schoenfeld et al. 2017 dose-response; Pelland et al. 2024).
// A primary muscle gets the full set, a secondary one half.

export const GROUPS = {
  upper_chest: 'Upper chest', chest: 'Chest', front_delts: 'Front delts', side_delts: 'Side delts', rear_delts: 'Rear delts',
  rotator_cuff: 'Rotator cuff', biceps: 'Biceps', brachialis: 'Brachialis', triceps: 'Triceps', forearms: 'Forearms',
  abs: 'Abs', obliques: 'Obliques', traps: 'Traps', mid_back: 'Upper back (rhomboids)', lats: 'Lats', lower_back: 'Lower back',
  glutes: 'Glutes', glute_med: 'Outer glutes (abductors)', hip_flexors: 'Hip flexors', quads: 'Quads',
  adductors: 'Inner thigh (adductors)', hamstrings: 'Hamstrings', calves: 'Calves', soleus: 'Soleus', shins: 'Shins (tibialis)',
} as const;
export type Group = keyof typeof GROUPS;

/** Small helper muscles: they get trained by the big lifts, so they aren't suggested as a focus. */
export const SMALL: Group[] = ['rotator_cuff', 'brachialis', 'hip_flexors', 'soleus', 'shins', 'forearms'];

/** Seed muscle name → groups. First match wins. */
const RULES: [RegExp, Group[]][] = [
  [/upper chest/, ['upper_chest']], [/chest/, ['chest']],
  [/rear delt/, ['rear_delts']], [/rotator/, ['rotator_cuff']], [/front delt/, ['front_delts']], [/side delt/, ['side_delts']],
  [/shoulder/, ['front_delts', 'side_delts']],
  [/brachialis/, ['brachialis']], [/bicep/, ['biceps']], [/tricep/, ['triceps']], [/forearm/, ['forearms']],
  [/oblique/, ['obliques']], [/abs|core/, ['abs']], [/trap/, ['traps']], [/lats?\b/, ['lats']], [/mid back/, ['mid_back']],
  [/lower back/, ['lower_back']], [/glute med|glute min|outer thigh/, ['glute_med']], [/glute/, ['glutes']],
  [/inner thigh|adductor/, ['adductors']], [/hip flexor/, ['hip_flexors']], [/quad/, ['quads']], [/hamstring/, ['hamstrings']],
  [/shin|tibialis/, ['shins']], [/soleus/, ['soleus']], [/calves|calf/, ['calves']],
];

export function toGroups(list: string): Group[] {
  const out = new Set<Group>();
  for (const raw of list.split(',')) {
    const m = raw.trim().toLowerCase();
    const hit = m && RULES.find(([re]) => re.test(m));
    if (hit) hit[1].forEach((g) => out.add(g));
  }
  return [...out];
}

export type Level = 'none' | 'low' | 'building' | 'good' | 'high';
export const level = (perWeek: number): Level =>
  perWeek <= 0 ? 'none' : perWeek < 5 ? 'low' : perWeek < 10 ? 'building' : perWeek <= 20 ? 'good' : 'high';

export type MuscleEx = { id: string; primary_muscles: string; secondary_muscles: string };
export type LoadSet = { exercise_id: string; start_time: number };

/** Sets per week per group over the last `weeks`, plus which exercises fed each group. */
export function muscleLoad(sets: LoadSet[], exercises: MuscleEx[], weeks = 4, now = Date.now()) {
  const since = now - weeks * 7 * 86_400_000;
  const map = new Map(exercises.map((e) => [e.id, { p: toGroups(e.primary_muscles), s: toGroups(e.secondary_muscles) }]));
  const load = Object.fromEntries(Object.keys(GROUPS).map((g) => [g, { perWeek: 0, byEx: {} as Record<string, number> }])) as
    Record<Group, { perWeek: number; byEx: Record<string, number> }>;
  for (const set of sets) {
    if (set.start_time < since) continue;
    const m = map.get(set.exercise_id);
    if (!m) continue;
    const add = (g: Group, w: number) => {
      load[g].perWeek += w / weeks;
      load[g].byEx[set.exercise_id] = (load[g].byEx[set.exercise_id] ?? 0) + w;
    };
    m.p.forEach((g) => add(g, 1));
    m.s.filter((g) => !m.p.includes(g)).forEach((g) => add(g, 0.5));
  }
  return load;
}
