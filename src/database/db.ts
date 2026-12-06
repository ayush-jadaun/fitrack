import { openDatabaseSync } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';

// One connection shared by the UI and the background location task.
export const DB_NAME = 'fitos.db';
export const db = openDatabaseSync(DB_NAME);

export const uuid = () => randomUUID();
export const now = () => Date.now();

/** Local calendar day (YYYY-MM-DD) for grouping; timestamps are stored as UTC epoch ms. */
export function dayKey(d: Date | number = new Date()) {
  const x = new Date(d);
  const m = `${x.getMonth() + 1}`.padStart(2, '0');
  const dd = `${x.getDate()}`.padStart(2, '0');
  return `${x.getFullYear()}-${m}-${dd}`;
}

export function startOfDay(d: Date | number = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x.getTime();
}

export const DAY_MS = 86_400_000;
