// Weight goal: "81.5 → 71.5 kg by 8 March". Pure (node tests).
// 1 kg of body weight lost ≈ 7,700 kcal (mostly fat; Hall 2008 uses ~7,700 for the long run).

export type WeightGoal = { startKg: number; startAt: number; targetKg: number; targetAt: number };
const DAY = 86_400_000, KCAL_PER_KG = 7700;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/**
 * Progress against a straight line from start to target. Within 0.5 kg of the line counts as on track
 * (day-to-day water swings are bigger than that).
 */
export function weightGoalStatus(g: WeightGoal, currentKg: number, now = Date.now()) {
  const total = g.targetKg - g.startKg; // negative when losing
  const pct = total ? clamp((currentKg - g.startKg) / total, 0, 1) : 1;
  const toGo = Math.abs(currentKg - g.targetKg);
  const weeksLeft = Math.max(0, (g.targetAt - now) / (7 * DAY));
  const perWeek = weeksLeft > 0 ? toGo / weeksLeft : null;
  const expected = g.startKg + total * clamp((now - g.startAt) / (g.targetAt - g.startAt), 0, 1);
  const reached = total < 0 ? currentKg <= g.targetKg : currentKg >= g.targetKg;
  const ahead = total < 0 ? currentKg <= expected + 0.5 : currentKg >= expected - 0.5;
  const status: 'done' | 'missed' | 'on-track' | 'behind' = reached ? 'done' : weeksLeft <= 0 ? 'missed' : ahead ? 'on-track' : 'behind';
  return {
    pct, toGo, weeksLeft, expected, status,
    perWeek, // kg per week still needed
    deficitPerDay: perWeek != null ? (perWeek * KCAL_PER_KG) / 7 : null,
    fast: perWeek != null && perWeek > currentKg * 0.01, // more than 1 % of body weight a week
  };
}
