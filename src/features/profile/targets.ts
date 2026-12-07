// Personal targets from a profile. Pure functions (no RN imports) so they run under `node` tests.
// Sources: Mifflin-St Jeor BMR (1990); standard activity multipliers; ISSN protein position stand
// (1.4-2.0 g/kg for active people); Dietary Guidelines fibre 14 g/1000 kcal; EFSA/IOM water ~35 ml/kg baseline.

export type Goal = 'lose' | 'maintain' | 'fit' | 'muscle';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very';
export type Sex = 'male' | 'female' | null;

export type ProfileInput = {
  sex: Sex; age: number; heightCm: number; weightKg: number;
  activity: Activity; goal: Goal; gymPerWeek: number; runKmPerWeek: number;
};

export const GOALS: { key: Goal; label: string; sub: string }[] = [
  { key: 'lose', label: 'Lose fat', sub: '~20% calorie deficit, high protein to keep muscle' },
  { key: 'maintain', label: 'Maintain', sub: 'Eat at maintenance, keep current weight' },
  { key: 'fit', label: 'Stay fit', sub: 'Maintenance calories, performance focus' },
  { key: 'muscle', label: 'Build muscle', sub: '~10% surplus, high protein' },
];

export const ACTIVITY: { key: Activity; label: string; sub: string; factor: number }[] = [
  { key: 'sedentary', label: 'Sedentary', sub: 'Desk job, little walking', factor: 1.2 },
  { key: 'light', label: 'Light', sub: 'Train 1-3 days/week or on your feet a bit', factor: 1.375 },
  { key: 'moderate', label: 'Moderate', sub: 'Train 3-5 days/week', factor: 1.55 },
  { key: 'active', label: 'Active', sub: 'Hard training 6-7 days/week', factor: 1.725 },
  { key: 'very', label: 'Very active', sub: 'Physical job + daily training', factor: 1.9 },
];

const CAL_ADJ: Record<Goal, number> = { lose: -0.2, maintain: 0, fit: 0, muscle: 0.1 };
const PROTEIN_G_PER_KG: Record<Goal, number> = { lose: 2.0, maintain: 1.6, fit: 1.6, muscle: 1.8 };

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

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

export function computeTargets(p: ProfileInput) {
  const factor = ACTIVITY.find((a) => a.key === p.activity)?.factor ?? 1.375;
  const b = bmr(p);
  const tdee = b * factor;
  const kcal = roundTo(Math.max(p.sex === 'female' ? 1200 : 1500, tdee * (1 + CAL_ADJ[p.goal])), 50);

  // protein on a reference weight: at BMI > 25 use the weight at BMI 25 so targets stay realistic
  const bmiNow = bmi(p.weightKg, p.heightCm);
  const refKg = bmiNow > 25 ? 25 * (p.heightCm / 100) ** 2 : p.weightKg;
  const protein = roundTo(refKg * PROTEIN_G_PER_KG[p.goal], 5);

  const fat = roundTo(Math.max(0.6 * p.weightKg, (kcal * 0.25) / 9), 5);
  const carbs = roundTo(Math.max(0, (kcal - protein * 4 - fat * 9) / 4), 5);
  const fibre = Math.round((kcal / 1000) * 14);

  // water: 35 ml/kg baseline + ~500 ml per training session, spread over the week
  const sessions = p.gymPerWeek + Math.ceil(p.runKmPerWeek / 5);
  const waterMl = Math.min(5000, Math.max(2000, roundTo(35 * p.weightKg + (sessions * 500) / 7, 250)));

  const steps = p.goal === 'lose' ? 10000 : 8000;
  return {
    bmi: bmiNow, bmr: b, tdee, kcal, protein, fat, carbs, fibre, waterMl, steps,
    weeklyGym: p.gymPerWeek, weeklyRunKm: p.runKmPerWeek,
    proteinPerKg: PROTEIN_G_PER_KG[p.goal], refKg,
  };
}
