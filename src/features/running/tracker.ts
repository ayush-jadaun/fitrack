import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { db, now, uuid } from '@/database/db';
import { latestValue } from '@/database/repositories/body';
import { estimateCalories, processRun, type RawPoint } from './gps';
import { ACCENTS } from '@/components/theme';
import { getSettings } from '@/hooks/useSettings';
import { endLive, liveRun } from '@/services/live';

export const LOCATION_TASK = 'fitos-run-location';
export type RunMode = 'run' | 'walk' | 'treadmill' | 'indoor_walk';
export type ActiveRun = {
  id: string; mode: RunMode; status: 'active' | 'paused'; start_time: number;
  segment: number; active_s: number; resumed_at: number | null;
};

// Must be defined at module scope so the OS can wake JS for background updates.
// Every fix is written straight to SQLite, so nothing is lost if the app is killed.
TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn('location task error', error.message);
    return;
  }
  const { locations } = (data ?? { locations: [] }) as { locations: Location.LocationObject[] };
  if (!locations.length) return;
  const run = await db.getFirstAsync<{ id: string; segment: number }>(
    "SELECT id, segment FROM runs WHERE status = 'active' LIMIT 1",
  );
  if (!run) return; // paused/finished: drop stray fixes
  await db.withTransactionAsync(async () => {
    for (const l of locations) {
      const c = l.coords;
      await db.runAsync(
        'INSERT INTO gps_points (run_id, segment, lat, lon, alt, accuracy, speed, ts) VALUES (?,?,?,?,?,?,?,?)',
        run.id, run.segment, c.latitude, c.longitude, c.altitude ?? null, c.accuracy ?? null,
        c.speed != null && c.speed >= 0 ? c.speed : null, l.timestamp,
      );
    }
  });
});

export type PermissionState = { foreground: boolean; background: boolean; canAskAgain: boolean; servicesOn: boolean };

export async function checkPermissions(): Promise<PermissionState> {
  const [fg, bg, on] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
    Location.hasServicesEnabledAsync(),
  ]);
  return { foreground: fg.granted, background: bg.granted, canAskAgain: fg.canAskAgain, servicesOn: on };
}

/** Foreground first (required), then "Always"/background. Returns final state. */
export async function requestPermissions(): Promise<PermissionState> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.granted) {
    try { await Location.requestBackgroundPermissionsAsync(); } catch { /* user can still run with screen on */ }
  }
  return checkPermissions();
}

async function startUpdates() {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) return;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 1000,          // Android: ~1 Hz while moving
    distanceInterval: 3,         // no callbacks while standing still -> saves battery
    activityType: Location.ActivityType.Fitness,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Kaizen is recording your activity',
      notificationBody: 'GPS route is being saved on this device.',
      notificationColor: ACCENTS[getSettings().accent]?.a ?? '#E9C46A',
      killServiceOnDestroy: false,
    },
  });
}

async function stopUpdates() {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  } catch (e) { console.warn('stop updates', e); }
}

export const getActiveRun = () =>
  db.getFirstAsync<ActiveRun>("SELECT id, mode, status, start_time, segment, active_s, resumed_at FROM runs WHERE status IN ('active','paused') LIMIT 1");

export async function startRun(mode: 'run' | 'walk') {
  const existing = await getActiveRun();
  if (existing) return existing.id;
  const id = uuid(), t = now();
  await db.runAsync(
    "INSERT INTO runs (id, mode, status, start_time, segment, active_s, resumed_at, created_at, updated_at) VALUES (?,?, 'active', ?, 0, 0, ?, ?, ?)",
    id, mode, t, t, t, t,
  );
  try {
    await startUpdates();
  } catch (e) {
    await db.runAsync('DELETE FROM runs WHERE id = ?', id);
    throw e;
  }
  liveRun(mode, 0, false);
  return id;
}

export async function pauseRun(r: ActiveRun) {
  await stopUpdates();
  const t = now();
  await db.runAsync(
    "UPDATE runs SET status = 'paused', active_s = active_s + ?, resumed_at = NULL, updated_at = ? WHERE id = ?",
    r.resumed_at ? (t - r.resumed_at) / 1000 : 0, t, r.id,
  );
  liveRun(r.mode, timerSeconds(r), true);
}

export async function resumeRun(r: ActiveRun) {
  const t = now();
  await db.runAsync(
    "UPDATE runs SET status = 'active', segment = segment + 1, resumed_at = ?, updated_at = ? WHERE id = ?", t, t, r.id,
  );
  await startUpdates();
  liveRun(r.mode, r.active_s, false);
}

/** Re-attach GPS after the app was killed or restarted mid-run (PRD 5.4 recovery). */
export async function recoverActiveRun() {
  const r = await getActiveRun();
  if (r?.status === 'active') {
    const p = await checkPermissions();
    if (p.foreground) await startUpdates().catch((e) => console.warn('recover', e));
  }
  return r;
}

export const loadRawPoints = (runId: string) =>
  db.getAllAsync<RawPoint>('SELECT lat, lon, ts, segment, accuracy, alt, speed FROM gps_points WHERE run_id = ? ORDER BY ts', runId);

export const timerSeconds = (r: ActiveRun) => r.active_s + (r.status === 'active' && r.resumed_at ? (now() - r.resumed_at) / 1000 : 0);

export async function finishRun(r: ActiveRun) {
  await stopUpdates();
  endLive('run');
  const t = now();
  const duration_s = timerSeconds(r);
  const s = processRun(await loadRawPoints(r.id));
  const kcal = estimateCalories(r.mode, s.distance_m, await latestValue('weight'));
  await db.runAsync(
    `UPDATE runs SET status = 'completed', end_time = ?, resumed_at = NULL, active_s = ?, duration_s = ?, moving_s = ?,
     distance_m = ?, avg_pace = ?, best_pace = ?, elev_gain_m = ?, calories = ?, gps_quality = ?, splits = ?, best_efforts = ?,
     route = ?, updated_at = ? WHERE id = ?`,
    t, duration_s, duration_s, s.moving_s, s.distance_m, s.avg_pace, s.best_pace, s.elev_gain_m, kcal, s.quality,
    JSON.stringify(s.splits), JSON.stringify(s.best_efforts), JSON.stringify(s.route), t, r.id,
  );
  return r.id;
}

export async function discardRun(r: ActiveRun) {
  await stopUpdates();
  endLive('run');
  await db.runAsync('DELETE FROM runs WHERE id = ?', r.id); // cascades gps_points
}

export async function addManualRun(p: { mode: RunMode; distance_m: number; duration_s: number; start_time: number; notes?: string }) {
  const id = uuid(), t = now();
  const kcal = estimateCalories(p.mode, p.distance_m, await latestValue('weight'));
  const pace = p.distance_m > 0 ? (p.duration_s / p.distance_m) * 1000 : null;
  await db.runAsync(
    `INSERT INTO runs (id, mode, status, start_time, end_time, active_s, duration_s, moving_s, distance_m, avg_pace, calories,
     gps_quality, notes, created_at, updated_at) VALUES (?,?, 'completed', ?,?,?,?,?,?,?,?, NULL, ?,?,?)`,
    id, p.mode, p.start_time, p.start_time + p.duration_s * 1000, p.duration_s, p.duration_s, p.duration_s, p.distance_m, pace, kcal,
    p.notes ?? null, t, t,
  );
  return id;
}
