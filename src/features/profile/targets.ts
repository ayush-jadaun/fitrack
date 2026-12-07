// Personal targets from a profile. Pure functions (no RN imports) so they run under `node` tests.
// Sources: Mifflin-St Jeor BMR (1990); Compendium of Physical Activities (net MET costs);
// ISSN protein position stand (1.4-2.0 g/kg, up to ~2.2+ in a deficit); ACSM/AND/DC sports-nutrition
// carbohydrate guidance (3-5 g/kg moderate, 5-7 g/kg moderate-high endurance volume);
// Dietary Guidelines fibre 14 g/1000 kcal; EFSA/IOM water ~35 ml/kg baseline.

export type Goal = 'lose' | 'recomp' | 'maintain' | 'fit' | 'muscle';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very';
export type RunGoal = 'none' | 'general' | '5k' | '10k' | 'half' | 'marathon';
export type Sex = 'male' | 'female' | null;

export type ProfileInput = {
  sex: Sex; age: number; heightCm: number; weightKg: number;
  activity: Activity; goal: Goal; gymPerWeek: number; runKmPerWeek: number;
};

export const GOALS: { key: Goal; label: string; sub: string }[] = [
  { key: 'lose', label: 'Lose fat', sub: '~20% calorie deficit, high protein to keep muscle' },
  { key: 'recomp', label: 'Lose fat + build muscle', sub: 'Recomposition: small ~10% deficit, very high protein, lift hard. Best for newer/returning lifters' },
  { key: 'maintain', label: 'Maintain', sub: 'Eat at maintenance, keep current weight' },
  { key: 'fit', label: 'Stay fit / performance', sub: 'Maintenance calories, fuel training and running' },
  { key: 'muscle', label: 'Build muscle', sub: '~10% surplus, high protein, fastest muscle gain' },
];

// Daily life OUTSIDE workouts (NEAT). Workouts are added separately below so they aren't double-counted.
export const ACTIVITY: { key: Activity; label: string; sub: string; factor: number }[] = [
  { key: 'sedentary', label: 'Mostly sitting', sub: 'Desk job / study, under ~5k steps', factor: 1.2 },
  { key: 'light', label: 'Lightly active', sub: 'Some walking, ~5-8k steps', factor: 1.3 },
  { key: 'moderate', label: 'Moderately active', sub: 'On your feet often, ~8-12k steps', factor: 1.4 },
  { key: 'active', label: 'Very active', sub: 'Standing/walking job, 12k+ steps', factor: 1.5 },
  { key: 'very', label: 'Physical labour', sub: 'Heavy manual work most of the day', factor: 1.6 },
];

export const RUN_GOALS: { key: RunGoal; label: string; sub: string; km: number }[] = [
  { key: 'none', label: "I don't run", sub: 'Strength / other only', km: 0 },
  { key: 'general', label: 'General fitness', sub: 'Easy runs for health, ~10-15 km/week', km: 12 },
  { key: '5k', label: 'Run a faster 5K', sub: '~15-25 km/week', km: 20 },
  { key: '10k', label: '10K', sub: '~25-40 km/week', km: 30 },
  { key: 'half', label: 'Half marathon', sub: '~35-50 km/week', km: 40 },
  { key: 'marathon', label: 'Marathon', sub: '~50-70 km/week', km: 55 },
];

const CAL_ADJ: Record<Goal, number> = { lose: -0.2, recomp: -0.1, maintain: 0, fit: 0, muscle: 0.1 };
const PROTEIN_G_PER_KG: Record<Goal, number> = { lose: 2.0, recomp: 2.2, maintain: 1.6, fit: 1.6, muscle: 1.8 };

// net exercise cost (above resting), so BMR isn't counted twice
const GYM_NET_KCAL_PER_KG_SESSION = 2.5; // ~3.5 MET for ~60 min, minus 1 MET resting (same as workoutCalories)
const RUN_NET_KCAL_PER_KG_KM = 0.9;

export const bmi = (weightKg: number, heightCm: number) => weightKg / (heightCm / 100) ** 2;

/** WHO adult categories, plus the lower cut-offs WHO suggests for South/East Asian populations. */
export function bmiCategory(b: number, asian = false) {
  const [over, obese] = asian ? [23, 27.5] : [25, 30];
  if (b < 18.5) return 'Underweight';
  if (b < over) return 'Healthy';
  if (b < obese) return 'Overweight';
  return 'Obese';
}

export function bmr(p: Pick<ProfileInput, 'sex' | 'age' | 'heightCm' | 'weightKg'>) {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  // unspecified sex: midpoint of the male (+5) and female (-161) constants
  return base + (p.sex === 'male' ? 5 : p.sex === 'female' ? -161 : -78);
}

/** Minimum daily carbs (g/kg) to fuel weekly running volume. Non-runners: no floor. */
export const carbFloorPerKg = (runKm: number) => (runKm >= 40 ? 5 : runKm >= 20 ? 4 : runKm > 0 ? 3 : 0);

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

export function computeTargets(p: ProfileInput) {
  const factor = ACTIVITY.find((a) => a.key === p.activity)?.factor ?? 1.3;
  const b = bmr(p);
  const exerciseKcal = (p.gymPerWeek * GYM_NET_KCAL_PER_KG_SESSION * p.weightKg + p.runKmPerWeek * RUN_NET_KCAL_PER_KG_KM * p.weightKg) / 7;
  const tdee = b * factor + exerciseKcal;
  let kcal = roundTo(Math.max(p.sex === 'female' ? 1200 : 1500, tdee * (1 + CAL_ADJ[p.goal])), 50);

  // protein on a reference weight: at BMI > 25 use the weight at BMI 25 so targets stay realistic
  const bmiNow = bmi(p.weightKg, p.heightCm);
  const refKg = bmiNow > 25 ? 25 * (p.heightCm / 100) ** 2 : p.weightKg;
  const protein = roundTo(refKg * PROTEIN_G_PER_KG[p.goal], 5);

  const fatFloor = 0.6 * p.weightKg;
  let fat = Math.max(fatFloor, (kcal * 0.25) / 9);
  let carbs = (kcal - protein * 4 - fat * 9) / 4;
  // runners: guarantee enough carbs, first by trimming fat (not below its floor), then by raising calories
  const carbMin = carbFloorPerKg(p.runKmPerWeek) * p.weightKg;
  let carbNote: string | null = null;
  if (carbs < carbMin) {
    fat = Math.max(fatFloor, (kcal - protein * 4 - carbMin * 4) / 9);
    carbs = (kcal - protein * 4 - fat * 9) / 4;
    if (carbs < carbMin - 1) {
      carbs = carbMin;
      kcal = roundTo(protein * 4 + carbs * 4 + fat * 9, 50);
    }
    carbNote = `Carbs kept ≥ ${carbFloorPerKg(p.runKmPerWeek)} g/kg to fuel ${p.runKmPerWeek} km/week of running.`;
  }
  fat = roundTo(fat, 5);
  carbs = roundTo(Math.max(0, carbs), 5);
  const fibre = Math.round((kcal / 1000) * 14);

  // water: 35 ml/kg baseline + ~500 ml per gym session and per ~5 km run, spread over the week
  const sessions = p.gymPerWeek + p.runKmPerWeek / 5;
  const waterMl = Math.min(5000, Math.max(2000, roundTo(35 * p.weightKg + (sessions * 500) / 7, 250)));

  const steps = p.goal === 'lose' || p.goal === 'recomp' ? 10000 : 8000;
  return {
    bmi: bmiNow, bmr: b, tdee, exerciseKcal, kcal, protein, fat, carbs, fibre, waterMl, steps,
    weeklyGym: p.gymPerWeek, weeklyRunKm: p.runKmPerWeek,
    proteinPerKg: PROTEIN_G_PER_KG[p.goal], refKg, carbNote,
  };
}
