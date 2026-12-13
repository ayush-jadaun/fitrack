import type { SQLiteBindValue } from 'expo-sqlite';
import { db } from '../db';

type Row = Record<string, SQLiteBindValue>;

/** Rows about to be deleted, so an Undo can put them back exactly (same ids, so sync sees a re-insert). */
export const snapshot = (table: string, where: string, ...args: SQLiteBindValue[]) =>
  db.getAllAsync<Row>(`SELECT * FROM ${table} WHERE ${where}`, ...args);

/** Re-insert snapshotted rows (parents before children). IGNORE, never REPLACE: a replace would cascade-delete children. */
export async function restore(table: string, rows: Row[]) {
  for (const r of rows) {
    const k = Object.keys(r);
    await db.runAsync(`INSERT OR IGNORE INTO ${table} (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`, ...k.map((x) => r[x]));
  }
}
