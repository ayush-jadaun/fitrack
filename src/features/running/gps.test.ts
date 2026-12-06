// Run: npm test   (Node >= 22.18 strips TS types natively)
import assert from 'node:assert/strict';
import { processRun, haversine, type RawPoint } from './gps.ts';

// 1 degree latitude ≈ 111.195 km
assert.ok(Math.abs(haversine(0, 0, 1, 0) - 111195) < 50, 'haversine');

// Synthetic run: 5.2 km north at 3.33 m/s (5:00/km), one fix per second, 5 m accuracy.
const mPerDegLat = 111195;
const raw: RawPoint[] = [];
const t0 = 1_700_000_000_000;
for (let s = 0; s <= 1560; s++) {
  raw.push({ lat: 12.9 + (s * 3.3333) / mPerDegLat, lon: 77.6, ts: t0 + s * 1000, segment: 0, accuracy: 5, alt: 900, speed: 3.33 });
}
const end = raw[raw.length - 1];
// junk: a teleport outlier, a bad-accuracy fix, an invalid coord
raw.splice(500, 0, { ...raw[500], lat: raw[500].lat + 0.01, ts: raw[500].ts + 500 });
raw.push({ ...raw[10], ts: raw[10].ts + 300, accuracy: 120 });
raw.push({ lat: 0, lon: 0, ts: t0 + 7, segment: 0, accuracy: 3, alt: null, speed: null });

// standing still for 60 s with jitter shouldn't add distance or moving time
for (let s = 1; s <= 60; s++) {
  raw.push({ ...end, lat: end.lat + ((s % 3) - 1) * 0.00002, ts: end.ts + s * 1000, segment: 0, speed: 0 });
}

const r = processRun(raw);
assert.ok(Math.abs(r.distance_m - 5200) < 40, `distance ${r.distance_m}`);
assert.ok(Math.abs((r.avg_pace ?? 0) - 300) < 6, `pace ${r.avg_pace}`);
assert.ok(Math.abs(r.moving_s - 1560) < 10, `moving ${r.moving_s}`);
assert.equal(r.splits.length, 6, 'five full km + partial');
assert.ok(Math.abs(r.splits[0].time_s - 300) < 5, `split ${r.splits[0].time_s}`);
assert.ok(Math.abs(r.best_efforts[5000] - 1500) < 10, `5k ${r.best_efforts[5000]}`);
assert.equal(r.best_efforts[10000], undefined);
assert.equal(r.elev_gain_m, 0, 'flat run');

// pause: segment 1 starts 10 min later 100 m away -> gap must not count
const seg1 = Array.from({ length: 301 }, (_, s): RawPoint => ({
  lat: 13.0 + (s * 3.3333) / mPerDegLat, lon: 77.6, ts: t0 + 2_400_000 + s * 1000, segment: 1, accuracy: 5, alt: null, speed: null,
}));
const r2 = processRun(raw.concat(seg1));
assert.ok(Math.abs(r2.distance_m - 6200) < 50, `paused distance ${r2.distance_m}`);
assert.equal(processRun(seg1).elev_gain_m, null, 'altitude coverage too low -> unreliable');

console.log('gps.test: all passed', { d: Math.round(r.distance_m), pace: r.avg_pace?.toFixed(1), splits: r.splits.length });
