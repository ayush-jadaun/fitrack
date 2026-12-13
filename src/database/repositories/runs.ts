import { db, now } from '../db';
import type { Split } from '@/features/running/gps';
import { prEligible } from '@/features/running/gps';

export type Run = {
  id: string; mode: string; status: string; start_time: number; end_time: number | null;
  duration_s: number | null; moving_s: number | null; distance_m: number | null; avg_pace: number | null;
  best_pace: number | null; elev_gain_m: number | null; calories: number | null; gps_quality: number | null;
  splits: string | null; best_efforts: string | null; route: string | null; notes: string | null;
};

export const listRuns = (limit = 100, offset = 0) =>
  db.getAllAsync<Run>("SELECT * FROM runs WHERE status = 'completed' ORDER BY start_time DESC LIMIT ? OFFSET ?", limit, offset);

export const getRun = (id: string) => db.getFirstAsync<Run>('SELECT * FROM runs WHERE id = ?', id);
export const setRunNotes = (id: string, notes: string) => db.runAsync('UPDATE runs SET notes = ?, updated_at = ? WHERE id = ?', notes, now(), id);
export const deleteRun = (id: string) => db.runAsync('DELETE FROM runs WHERE id = ?', id);
export const parseSplits = (r: Run): Split[] => (r.splits ? JSON.parse(r.splits) : []);

export type RunPRs = {
  efforts: Record<number, { seconds: number; runId: string; date: number }>;
  longest: { distance_m: number; runId: string; date: number } | null;
};

/** PRs from GPS runs whose trace quality is sufficient (PRD 5.8). */
export async function runPRs(): Promise<RunPRs> {
  const runs = await db.getAllAsync<Run>(
    "SELECT id, start_time, distance_m, gps_quality, best_efforts, mode FROM runs WHERE status = 'completed' AND mode = 'run'",
  );
  const efforts: RunPRs['efforts'] = {};
  let longest: RunPRs['longest'] = null;
  for (const r of runs) {
    if (!prEligible(r)) continue;
    if (!longest || (r.distance_m ?? 0) > longest.distance_m) longest = { distance_m: r.distance_m ?? 0, runId: r.id, date: r.start_time };
    const be: Record<string, number> = r.best_efforts ? JSON.parse(r.best_efforts) : {};
    for (const [d, s] of Object.entries(be)) {
      const k = Number(d);
      if (!efforts[k] || s < efforts[k].seconds) efforts[k] = { seconds: s, runId: r.id, date: r.start_time };
    }
  }
  return { efforts, longest };
}

export const runsBetween = (from: number, to: number) =>
  db.getAllAsync<Run>("SELECT * FROM runs WHERE status = 'completed' AND start_time >= ? AND start_time < ? ORDER BY start_time", from, to);
