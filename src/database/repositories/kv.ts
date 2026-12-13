import { db } from '../db';

// Small local-only prefs in the settings table. Only key 'app' is synced, so these stay on this phone.
export const getKV = async (key: string) =>
  (await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key))?.value ?? null;
export const setKV = (key: string, value: string) =>
  db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
