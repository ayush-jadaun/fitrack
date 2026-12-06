import { DAY_MS } from '@/database/db';

type P = { recorded_at: number; value: number };

/** Time-aware exponential moving average: smooths daily water-weight noise into a trend line. */
export function trendLine(ps: P[], halfLifeDays = 7) {
  let t: number | null = null, prevAt = 0;
  return ps.map((p) => {
    if (t == null) t = p.value;
    else {
      const a = 1 - Math.pow(0.5, (p.recorded_at - prevAt) / DAY_MS / halfLifeDays);
      t = t + a * (p.value - t);
    }
    prevAt = p.recorded_at;
    return { x: p.recorded_at, y: t };
  });
}

export function avgSince(ps: P[], days: number, end = Date.now()) {
  const xs = ps.filter((p) => p.recorded_at >= end - days * DAY_MS);
  return xs.length ? xs.reduce((s, p) => s + p.value, 0) / xs.length : null;
}

/** Change of the trend over the last `days` (null if not enough history). */
export function trendChange(ps: P[], days: number) {
  const tl = trendLine(ps);
  if (tl.length < 2) return null;
  const last = tl[tl.length - 1];
  const ref = [...tl].reverse().find((p) => p.x <= last.x - days * DAY_MS) ?? tl[0];
  return ref === last ? null : last.y - ref.y;
}
