import { Platform } from 'react-native';
import { DAY_MS, db, dayKey, now, startOfDay } from '@/database/db';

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
      await H.requestAuthorization({ toRead: ['HKQuantityTypeIdentifierStepCount'] });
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
}

export const stepsOn = async (day: string) =>
  (await db.getFirstAsync<{ steps: number }>('SELECT steps FROM daily_steps WHERE day = ?', day))?.steps ?? null;
