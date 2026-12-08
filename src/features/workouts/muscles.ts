// Muscle map: which muscle groups you've trained, in hard sets per week. Pure (node tests).
// Range: 10–20 hard sets per muscle per week (Schoenfeld et al. 2017 dose-response; Pelland et al. 2024).
// A primary muscle gets the full set, a secondary one half.

export type Group =
  | 'chest' | 'shoulders' | 'rear_delts' | 'biceps' | 'triceps' | 'forearms' | 'abs' | 'obliques'
  | 'traps' | 'lats' | 'mid_back' | 'lower_back' | 'glutes' | 'quads' | 'hamstrings' | 'adductors' | 'calves' | 'shins';

export const GROUPS: Record<Group, string> = {
  chest: 'Chest', shoulders: 'Shoulders', rear_delts: 'Rear delts', biceps: 'Biceps', triceps: 'Triceps',
  forearms: 'Forearms', abs: 'Abs', obliques: 'Obliques', traps: 'Traps', lats: 'Lats', mid_back: 'Mid back',
  lower_back: 'Lower back', glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', adductors: 'Inner thigh',
  calves: 'Calves', shins: 'Shins',
};

/** Seed muscle name → group. Order matters: first match wins. */
const RULES: [RegExp, Group][] = [
  [/rear delt|rotator/, 'rear_delts'], [/delt|shoulder/, 'shoulders'], [/chest/, 'chest'],
  [/bicep|brachialis/, 'biceps'], [/tricep/, 'triceps'], [/forearm/, 'forearms'],
  [/oblique/, 'obliques'], [/abs|core/, 'abs'], [/trap/, 'traps'], [/lat/, 'lats'], [/mid back/, 'mid_back'],
  [/lower back/, 'lower_back'], [/glute|outer thigh/, 'glutes'], [/inner thigh|adductor/, 'adductors'],
  [/quad|hip flexor/, 'quads'], [/hamstring/, 'hamstrings'], [/shin|tibialis/, 'shins'], [/calves|calf/, 'calves'],
];

export function toGroups(list: string): Group[] {
  const out = new Set<Group>();
  for (const raw of list.split(',')) {
    const m = raw.trim().toLowerCase();
    const hit = m && RULES.find(([re]) => re.test(m));
    if (hit) out.add(hit[1]);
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
