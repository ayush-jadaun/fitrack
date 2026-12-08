// "If you keep going like this" projection. Pure functions, no RN imports (runs under node tests).
// Energy: ~7700 kcal per kg of body fat; ~1800 kcal per kg of lean tissue gained (deposition + cost).
// Muscle potential: rate-of-gain guidelines by training age (Aragon/McDonald-style), % bodyweight per month,
// roughly halved for women, scaled by training frequency, protein and energy balance. Always an ESTIMATE.

export type TrainingAge = 'new' | 'lt1' | '1to3' | '3plus';
export const TRAINING_AGES: { key: TrainingAge; label: string; sub: string; pctPerMonth: number }[] = [
  { key: 'new', label: 'New to lifting', sub: 'Never trained, or under 6 months', pctPerMonth: 1.25 },
  { key: 'lt1', label: '6-12 months', sub: 'Consistent for under a year', pctPerMonth: 1.0 },
  { key: '1to3', label: '1-3 years', sub: 'Intermediate', pctPerMonth: 0.6 },
  { key: '3plus', label: '3+ years', sub: 'Advanced, slow gains', pctPerMonth: 0.3 },
];

export type ForecastInput = {
  sex: 'male' | 'female' | null;
  weightKg: number;
  trainingAge: TrainingAge;
  gymPerWeek: number;        // actual average
  proteinPerKg: number;      // actual average g/kg/day
  dailyBalance: number;      // intake - burn, kcal/day (negative = deficit)
  bmi?: number;              // lets newer lifters with extra body fat get the recomp allowance
};

const KCAL_PER_KG_FAT = 7700;
const KCAL_PER_KG_LEAN = 1800;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function forecast(p: ForecastInput, weeks: number) {
  const pct = TRAINING_AGES.find((t) => t.key === p.trainingAge)?.pctPerMonth ?? 1;
  const sexF = p.sex === 'female' ? 0.5 : p.sex === 'male' ? 1 : 0.75;
  const trainF = clamp(p.gymPerWeek / 3, 0, 1);                 // 3+ sessions/week = full stimulus
  const proteinF = clamp((p.proteinPerKg - 0.8) / (1.6 - 0.8), 0, 1); // full at >= 1.6 g/kg
  // Deficits blunt lean-mass gain (Murphy & Koehler 2022 meta-analysis: ~500 kcal/day roughly cancels the average gain).
  const baseEnergyF = p.dailyBalance >= 200 ? 1 : p.dailyBalance >= -200 ? 0.75 : p.dailyBalance >= -500 ? 0.5 : 0.3;
  // ...but newer lifters carrying extra fat keep building in a deficit when protein is high: overweight young men,
  // ~40 % deficit, 2.4 g/kg protein, 6 sessions/week gained ~1.2 kg lean mass in 4 weeks (Longland et al. 2016).
  // So for them the deficit penalty is halved (conservative: DXA lean mass includes water/glycogen).
  const recomp = (p.trainingAge === 'new' || p.trainingAge === 'lt1') && (p.bmi ?? 0) >= 25 && p.proteinPerKg >= 1.6 && p.dailyBalance < 200;
  const energyF = recomp ? 1 - (1 - baseEnergyF) / 2 : baseEnergyF;
  const months = weeks / 4.345;
  const muscleKg = p.weightKg * (pct / 100) * sexF * trainF * proteinF * energyF * months;

  const totalKcal = p.dailyBalance * 7 * weeks;
  const fatKg = (totalKcal - muscleKg * KCAL_PER_KG_LEAN) / KCAL_PER_KG_FAT;
  return {
    weeks, muscleKg, fatKg, weightKg: muscleKg + fatKg,
    limits: [
      trainF < 1 ? `Training ${p.gymPerWeek.toFixed(1)}×/week limits muscle gain (3+ is ideal).` : null,
      proteinF < 1 ? `Protein ${p.proteinPerKg.toFixed(1)} g/kg limits muscle gain (1.6+ is ideal).` : null,
      recomp ? 'New to lifting with some extra fat: a deficit slows muscle gain less for you (Longland 2016).' : null,
      p.dailyBalance < -750 ? 'A deficit this large risks losing muscle.' : null,
    ].filter((x): x is string => !!x),
  };
}

/** Least-squares slope (kg/week) of weight over time; null if too little data. */
export function weightSlopePerWeek(points: { recorded_at: number; value: number }[]) {
  if (points.length < 5) return null;
  const span = points[points.length - 1].recorded_at - points[0].recorded_at;
  if (span < 10 * 86_400_000) return null;
  const xs = points.map((p) => p.recorded_at / (7 * 86_400_000)), ys = points.map((p) => p.value);
  const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den ? num / den : null;
}
