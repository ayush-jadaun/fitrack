import { Platform } from 'react-native';
import { DAY_MS, db, dayKey, now, startOfDay } from '@/database/db';
import { nightWindow, summarizeSleep } from '@/features/health/recovery';

// Native health modules are required lazily so the other platform (and Expo Go) never loads them.
const hc = () => require('react-native-health-connect') as typeof import('react-native-health-connect');
const hk = () => require('@kingstinct/react-native-healthkit') as typeof import('@kingstinct/react-native-healthkit');

export async function connectHealth(): Promise<{ ok: boolean; reason?: string }> {
  try {
    if (Platform.OS === 'android') {
      const H = hc();
      if ((await H.getSdkStatus()) !== H.SdkAvailabilityStatus.SDK_AVAILABLE) {
        return { ok: false, reason: 'Health Connect is not installed or needs an update.' };
      }
      await H.initialize();
      const granted = await H.requestPermission([{ accessType: 'read', recordType: 'Steps' }]);
      return granted.some((p) => 'recordType' in p && p.recordType === 'Steps') ? { ok: true } : { ok: false, reason: 'Steps permission was not granted.' };
    }
    if (Platform.OS === 'ios') {
      const H = hk();
      if (!H.isHealthDataAvailable()) return { ok: false, reason: 'Apple Health is not available on this device.' };
      await H.requestAuthorization({
        toRead: [
          'HKQuantityTypeIdentifierStepCount', 'HKCategoryTypeIdentifierSleepAnalysis', 'HKQuantityTypeIdentifierRestingHeartRate',
          'HKQuantityTypeIdentifierHeartRateVariabilitySDNN', 'HKQuantityTypeIdentifierActiveEnergyBurned', 'HKQuantityTypeIdentifierVO2Max',
          'HKQuantityTypeIdentifierHeartRate', 'HKQuantityTypeIdentifierBodyMass',
        ],
      });
      return { ok: true }; // iOS never reveals whether read access was granted
    }
  } catch (e) {
    return { ok: false, reason: String(e) };
  }
  return { ok: false, reason: 'Unsupported platform.' };
}

async function stepsBetween(start: Date, end: Date): Promise<number | null> {
  if (Platform.OS === 'android') {
    const H = hc();
    await H.initialize();
    const r = await H.aggregateRecord({
      recordType: 'Steps',
      timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
    });
    return r.COUNT_TOTAL;
  }
  if (Platform.OS === 'ios') {
    const r = await hk().queryStatisticsForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], {
      filter: { date: { startDate: start, endDate: end } },
      unit: 'count',
    });
    return r.sumQuantity?.quantity ?? 0;
  }
  return null;
}

/** Pull the last `days` days of steps into the local cache. Failures are silent: cache stays as-is. */
export async function syncSteps(days = 7) {
  for (let i = 0; i < days; i++) {
    const s = startOfDay(now() - i * DAY_MS);
    try {
      const steps = await stepsBetween(new Date(s), new Date(Math.min(now(), s + DAY_MS)));
      if (steps == null) return;
      await db.runAsync(
        'INSERT INTO daily_steps (day, steps, source, updated_at) VALUES (?,?,?,?) ON CONFLICT(day) DO UPDATE SET steps = excluded.steps, source = excluded.source, updated_at = excluded.updated_at',
        dayKey(s), Math.round(steps), Platform.OS === 'ios' ? 'healthkit' : 'health_connect', now(),
      );
    } catch (e) {
      console.warn('step sync failed', e);
      return;
    }
  }
  await syncWearable(days).catch((e) => console.warn('wearable sync failed', e));
  await syncWeight(days).catch((e) => console.warn('weight sync failed', e));
}

/**
 * iPhone: body-weight samples from Apple Health (smart scale, Health app) into body_measurements as 'device'.
 * Row id is derived from the HealthKit sample uuid, so re-syncs are no-ops; any weight already logged at the
 * same instant (e.g. a manual entry) wins and is never overwritten.
 */
async function syncWeight(days: number) {
  if (Platform.OS !== 'ios') return;
  const H = hk();
  if (!H.isHealthDataAvailable()) return;
  // users who connected before weight existed: iOS only shows the sheet if this type was never asked for
  await H.requestAuthorization({ toRead: ['HKQuantityTypeIdentifierBodyMass'] });
  const samples = await H.queryQuantitySamples('HKQuantityTypeIdentifierBodyMass', {
    limit: 0, unit: 'kg', filter: { date: { startDate: new Date(startOfDay(now() - days * DAY_MS)), endDate: new Date() } },
  });
  for (const x of samples) {
    const at = new Date(x.startDate).getTime();
    await db.runAsync(
      `INSERT OR IGNORE INTO body_measurements (id, type, value, unit, source, notes, recorded_at)
       SELECT ?, 'weight', ?, 'kg', 'device', ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM body_measurements WHERE type = 'weight' AND recorded_at = ?)`,
      `hk:${x.uuid}`, Math.round(x.quantity * 100) / 100, `Apple Health · ${x.sourceRevision?.source?.name ?? 'unknown'}`, at, at,
    );
  }
}

/**
 * iPhone: sleep (stages), resting heart rate, HRV, active calories and VO2 max per day from Apple Health,
 * whatever wrote them (a Gabit ring, Apple Watch, the phone). Missing types stay NULL.
 */
async function syncWearable(days: number) {
  if (Platform.OS !== 'ios') return;
  const H = hk();
  const stat = async (id: Parameters<typeof H.queryStatisticsForQuantity>[0], kind: 'cumulativeSum' | 'discreteAverage', unit: string, from: number, to: number) => {
    try {
      const r = await H.queryStatisticsForQuantity(id, [kind], { filter: { date: { startDate: new Date(from), endDate: new Date(to) } }, unit } as never);
      const q = kind === 'cumulativeSum' ? r.sumQuantity : r.averageQuantity;
      return q?.quantity ?? null;
    } catch { return null; }
  };
  for (let i = 0; i < days; i++) {
    const s = startOfDay(now() - i * DAY_MS), e = Math.min(now(), s + DAY_MS);
    const w = nightWindow(s);
    let sleep: ReturnType<typeof summarizeSleep> | null = null;
    try {
      const samples = await H.queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', {
        limit: 0, filter: { date: { startDate: new Date(w.from), endDate: new Date(Math.min(now(), w.to)) } },
      });
      if (samples.length) {
        sleep = summarizeSleep(samples.map((x) => ({ start: new Date(x.startDate).getTime(), end: new Date(x.endDate).getTime(), value: Number(x.value) })));
      }
    } catch { /* no sleep permission or data */ }
    const [rhr, hrv, kcal, vo2] = await Promise.all([
      stat('HKQuantityTypeIdentifierRestingHeartRate', 'discreteAverage', 'count/min', s, e),
      stat('HKQuantityTypeIdentifierHeartRateVariabilitySDNN', 'discreteAverage', 'ms', w.from, Math.min(now(), w.to)),
      stat('HKQuantityTypeIdentifierActiveEnergyBurned', 'cumulativeSum', 'kcal', s, e),
      stat('HKQuantityTypeIdentifierVO2Max', 'discreteAverage', 'ml/(kg*min)', s - 30 * DAY_MS, e),
    ]);
    if (!sleep && rhr == null && hrv == null && kcal == null) continue;
    await db.runAsync(
      `INSERT INTO daily_health (day, sleep_min, deep_min, rem_min, awake_min, rhr, hrv, active_kcal, vo2max, source, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(day) DO UPDATE SET sleep_min = excluded.sleep_min, deep_min = excluded.deep_min, rem_min = excluded.rem_min,
         awake_min = excluded.awake_min, rhr = excluded.rhr, hrv = excluded.hrv, active_kcal = excluded.active_kcal,
         vo2max = excluded.vo2max, source = excluded.source, updated_at = excluded.updated_at`,
      dayKey(s), sleep?.asleepMin ?? null, sleep?.hasStages ? sleep.deepMin : null, sleep?.hasStages ? sleep.remMin : null,
      sleep?.awakeMin ?? null, rhr, hrv, kcal, vo2, 'healthkit', now(),
    );
  }
}

export type DailyHealth = {
  day: string; sleep_min: number | null; deep_min: number | null; rem_min: number | null; awake_min: number | null;
  rhr: number | null; hrv: number | null; active_kcal: number | null; vo2max: number | null;
};
/** Wearable rows, newest first. */
export const recentHealth = (days = 15) =>
  db.getAllAsync<DailyHealth>('SELECT * FROM daily_health ORDER BY day DESC LIMIT ?', days).catch(() => [] as DailyHealth[]);

export const stepsOn = async (day: string) =>
  (await db.getFirstAsync<{ steps: number }>('SELECT steps FROM daily_steps WHERE day = ?', day))?.steps ?? null;
