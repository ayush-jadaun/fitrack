// Pure GPS processing. No React/Expo imports so it runs under `node` for tests.
// Raw samples are never modified; this derives a processed route + stats from them.

export type RawPoint = {
  lat: number; lon: number; ts: number; segment: number;
  accuracy: number | null; alt: number | null; speed: number | null;
};
export type Split = { index: number; distance_m: number; time_s: number; pace: number; elev_gain_m: number | null };
export type RunStats = {
  distance_m: number;
  moving_s: number;
  active_s: number;          // time inside recording segments (excludes pauses)
  avg_pace: number | null;   // s/km over moving time
  best_pace: number | null;  // fastest ~200 m rolling window
  elev_gain_m: number | null; // null when altitude is unreliable
  splits: Split[];
  best_efforts: Record<number, number>; // distance_m -> seconds
  route: [number, number][];  // [lon, lat]
  quality: number;            // 0..1
  accepted: number;
  rawCount: number;
};

// Tunables. Loose enough not to over-filter real running, tight enough to drop junk.
export const CFG = {
  maxAccuracyM: 30,       // drop fixes worse than this
  maxSpeedMS: 12,         // ~1:23/km; faster than any runner -> outlier
  stationaryFactor: 1,    // ignore moves smaller than the reported accuracy (capped)
  stationaryCapM: 12,
  minMoveM: 2,
  movingSpeedMS: 0.5,     // below this the runner is standing still
  maxGapS: 30,            // longer gaps within a segment don't count as moving time
  outlierResetAfter: 5,   // after N consecutive "outliers" the anchor is probably the bad point
  elevMinCoverage: 0.8,
  elevThresholdM: 2,
};

const R = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversine(aLat: number, aLon: number, bLat: number, bLon: number) {
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const validCoord = (p: RawPoint) =>
  Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 &&
  !(p.lat === 0 && p.lon === 0) && Number.isFinite(p.ts);

type Acc = RawPoint & { cumD: number; cumT: number };

/** Filter raw samples into accepted route points with cumulative distance / moving time. */
export function filterPoints(raw: RawPoint[]): Acc[] {
  const pts = raw.filter((p) => validCoord(p) && (p.accuracy == null || p.accuracy <= CFG.maxAccuracyM))
    .sort((a, b) => a.ts - b.ts);
  const out: Acc[] = [];
  let prev = null as Acc | null;
  let rejects = 0;
  for (const p of pts) {
    if (!prev || p.segment !== prev.segment) {
      // new segment (after pause) starts fresh: no distance across the pause gap
      const base = prev as Acc | null;
      prev = { ...p, cumD: base?.cumD ?? 0, cumT: base?.cumT ?? 0 };
      out.push(prev);
      rejects = 0;
      continue;
    }
    const dt = (p.ts - prev.ts) / 1000;
    if (dt <= 0) continue;
    const d = haversine(prev.lat, prev.lon, p.lat, p.lon);
    const v = d / dt;
    if (v > CFG.maxSpeedMS && rejects < CFG.outlierResetAfter) { rejects++; continue; }
    rejects = 0;
    const acc = Math.min(CFG.stationaryCapM, Math.max(p.accuracy ?? 5, prev.accuracy ?? 5));
    const jitter = Math.max(CFG.minMoveM, CFG.stationaryFactor * acc);
    // stationary noise: keep anchor, wait for real movement (device speed is a second opinion)
    if (d < jitter || (p.speed != null && p.speed >= 0 && p.speed < 0.3 && d < 2 * jitter)) continue;
    const moving = v >= CFG.movingSpeedMS && dt <= CFG.maxGapS;
    prev = { ...p, cumD: prev.cumD + d, cumT: prev.cumT + (moving ? dt : 0) };
    out.push(prev);
  }
  return out;
}

/** Time at which cumulative distance reaches `target`, linearly interpolated. */
function timeAt(pts: Acc[], target: number, from = 0) {
  for (let i = Math.max(1, from); i < pts.length; i++) {
    if (pts[i].cumD >= target) {
      const a = pts[i - 1], b = pts[i];
      const f = b.cumD === a.cumD ? 0 : (target - a.cumD) / (b.cumD - a.cumD);
      return { t: a.cumT + f * (b.cumT - a.cumT), i };
    }
  }
  return null;
}

/** Fastest time over `dist` metres anywhere in the run (two-pointer sliding window). */
export function bestEffort(pts: Acc[], dist: number): number | null {
  if (!pts.length || pts[pts.length - 1].cumD < dist) return null;
  let best = Infinity, i = 0;
  for (let j = 1; j < pts.length; j++) {
    while (i + 1 < j && pts[j].cumD - pts[i + 1].cumD >= dist) i++;
    const span = pts[j].cumD - pts[i].cumD;
    if (span >= dist) {
      const t = (pts[j].cumT - pts[i].cumT) * (dist / span); // scale to exact distance
      if (t > 0) best = Math.min(best, t);
    }
  }
  return isFinite(best) ? best : null;
}

function elevationGain(pts: Acc[], from = 0, to = pts.length): number | null {
  const slice = pts.slice(from, to);
  const withAlt = slice.filter((p) => p.alt != null);
  if (slice.length < 5 || withAlt.length / slice.length < CFG.elevMinCoverage) return null;
  // 5-point moving average, then hysteresis so GPS altitude noise doesn't accumulate
  const sm = withAlt.map((_, k) => {
    const w = withAlt.slice(Math.max(0, k - 2), k + 3);
    return w.reduce((s, p) => s + (p.alt as number), 0) / w.length;
  });
  let gain = 0, ref = sm[0];
  for (const a of sm) {
    if (a - ref >= CFG.elevThresholdM) { gain += a - ref; ref = a; } else if (a < ref) ref = a;
  }
  return gain;
}

export function computeSplits(pts: Acc[], unitM = 1000): Split[] {
  const total = pts.length ? pts[pts.length - 1].cumD : 0;
  const splits: Split[] = [];
  let prevT = 0, prevIdx = 0;
  for (let k = 1; k * unitM <= total + 1e-6 || (k - 1) * unitM < total; k++) {
    const target = Math.min(k * unitM, total);
    const hit = timeAt(pts, target, prevIdx);
    if (!hit) break;
    const dist = target - (k - 1) * unitM;
    if (dist < 50) break; // ignore tiny trailing fragment
    const time = hit.t - prevT;
    splits.push({ index: k, distance_m: dist, time_s: time, pace: (time / dist) * 1000, elev_gain_m: elevationGain(pts, prevIdx, hit.i + 1) });
    prevT = hit.t; prevIdx = hit.i;
    if (target >= total) break;
  }
  return splits;
}

/** Smoothed pace (s/km) over the last `windowS` seconds of moving time. Used for live "current pace". */
export function currentPace(pts: Acc[], windowS = 30): number | null {
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  if (Date.now() - last.ts > 15_000 && last.ts < Date.now()) return null; // no recent fix
  let i = pts.length - 1;
  while (i > 0 && last.cumT - pts[i - 1].cumT <= windowS && pts[i - 1].segment === last.segment) i--;
  const d = last.cumD - pts[i].cumD, t = last.cumT - pts[i].cumT;
  return d > 10 && t > 0 ? (t / d) * 1000 : null;
}

export const BEST_EFFORT_DISTANCES = [1000, 3000, 5000, 10000, 21097.5, 42195];

export function processRun(raw: RawPoint[], unitM = 1000): RunStats & { points: Acc[] } {
  const pts = filterPoints(raw);
  const last = pts[pts.length - 1];
  const distance_m = last?.cumD ?? 0;
  const moving_s = last?.cumT ?? 0;

  // active time = sum of each segment's first->last raw timestamp
  const seg = new Map<number, [number, number]>();
  for (const p of raw) {
    const s = seg.get(p.segment);
    seg.set(p.segment, s ? [Math.min(s[0], p.ts), Math.max(s[1], p.ts)] : [p.ts, p.ts]);
  }
  let active_s = 0;
  seg.forEach(([a, b]) => (active_s += (b - a) / 1000));

  const best_efforts: Record<number, number> = {};
  for (const d of BEST_EFFORT_DISTANCES) {
    const t = bestEffort(pts, d);
    if (t != null) best_efforts[d] = t;
  }
  const b200 = bestEffort(pts, 200);
  const goodAcc = raw.filter((p) => p.accuracy != null && p.accuracy <= 20).length;
  return {
    distance_m, moving_s, active_s,
    avg_pace: distance_m > 50 && moving_s > 0 ? (moving_s / distance_m) * 1000 : null,
    best_pace: b200 != null ? b200 * 5 : null,
    elev_gain_m: elevationGain(pts),
    splits: computeSplits(pts, unitM),
    best_efforts,
    route: pts.map((p) => [p.lon, p.lat]),
    quality: raw.length ? goodAcc / raw.length : 0,
    accepted: pts.length,
    rawCount: raw.length,
    points: pts,
  };
}

/** PRs only count if the GPS trace is trustworthy (PRD 5.8). */
export const prEligible = (s: { gps_quality: number | null; distance_m: number | null }) =>
  (s.gps_quality ?? 0) >= 0.7 && (s.distance_m ?? 0) >= 1000;

/** Rough MET-style estimate, clearly labelled as estimated in UI. kcal ≈ factor × kg × km. */
export function estimateCalories(mode: string, distance_m: number, weightKg: number | null) {
  const factor = mode === 'walk' || mode === 'indoor_walk' ? 0.53 : 1.0;
  return factor * (weightKg ?? 70) * (distance_m / 1000);
}
