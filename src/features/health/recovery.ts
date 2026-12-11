// Sleep + recovery maths from Apple Health samples (e.g. written by a Gabit smart ring). Pure (node tests).

export type SleepSample = { start: number; end: number; value: number }; // HKCategoryValueSleepAnalysis
// 0 inBed, 1 asleep (unspecified), 2 awake, 3 core, 4 deep, 5 REM
const ASLEEP = new Set([1, 3, 4, 5]);

/** Total minutes covered by intervals, overlaps counted once (ring + phone may both write the same night). */
export function unionMinutes(iv: { start: number; end: number }[]) {
  const s = [...iv].filter((x) => x.end > x.start).sort((a, b) => a.start - b.start);
  let total = 0, curS = -1, curE = -1;
  for (const x of s) {
    if (x.start > curE) { if (curE > curS) total += curE - curS; curS = x.start; curE = x.end; }
    else curE = Math.max(curE, x.end);
  }
  if (curE > curS) total += curE - curS;
  return total / 60_000;
}

/** Last night's sleep for a day: samples between 18:00 the day before and 14:00 that day. */
export function nightWindow(dayStart: number) {
  return { from: dayStart - 6 * 3_600_000, to: dayStart + 14 * 3_600_000 };
}

export function summarizeSleep(samples: SleepSample[]) {
  const pick = (f: (v: number) => boolean) => unionMinutes(samples.filter((s) => f(s.value)));
  const asleep = pick((v) => ASLEEP.has(v));
  return {
    asleepMin: asleep,
    deepMin: pick((v) => v === 4),
    remMin: pick((v) => v === 5),
    awakeMin: pick((v) => v === 2),
    hasStages: samples.some((s) => s.value >= 3),
  };
}

export type DayHealth = { sleepMin: number | null; rhr: number | null; hrv: number | null };

/**
 * Readiness from last night vs the personal baseline (previous days): HRV up and resting HR down = recovered.
 * Returns null until there's a baseline of at least 4 days with HRV or RHR.
 */
export function readiness(today: DayHealth, history: DayHealth[]) {
  const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length >= 4 ? v.reduce((a, b) => a + b) / v.length : null; };
  const hrvBase = avg(history.map((h) => h.hrv)), rhrBase = avg(history.map((h) => h.rhr));
  if (hrvBase == null && rhrBase == null) return null;
  let score = 70;
  const why: string[] = [];
  if (today.hrv != null && hrvBase) {
    const d = (today.hrv - hrvBase) / hrvBase;
    score += Math.max(-25, Math.min(20, d * 100));
    if (d <= -0.1) why.push(`HRV ${Math.round(-d * 100)}% below your normal`);
    else if (d >= 0.1) why.push(`HRV ${Math.round(d * 100)}% above your normal`);
  }
  if (today.rhr != null && rhrBase) {
    const d = today.rhr - rhrBase;
    score -= Math.max(-10, Math.min(20, d * 3));
    if (d >= 3) why.push(`resting heart rate +${Math.round(d)} bpm`);
    else if (d <= -3) why.push(`resting heart rate ${Math.round(d)} bpm`);
  }
  if (today.sleepMin != null) {
    if (today.sleepMin < 360) { score -= 10; why.push(`only ${Math.floor(today.sleepMin / 60)}h ${Math.round(today.sleepMin % 60)}m sleep`); }
    else if (today.sleepMin >= 450) score += 5;
  }
  score = Math.round(Math.max(0, Math.min(100, score)));
  const level = score >= 75 ? 'push' : score >= 55 ? 'normal' : 'easy';
  return { score, level: level as 'push' | 'normal' | 'easy', why };
}
