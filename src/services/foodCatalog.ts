import { db, now } from '@/database/db';
import { anyClient } from './sync';

// Shared food catalog: rows live in Supabase `food_catalog` (per 100 g), so new foods ship without an app update.
// On launch we pull rows changed since the last pull and upsert them as built-in foods (favourites are kept).
const COLS = ['name', 'serving_name', 'serving_g', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'sat_fat', 'sodium_mg', 'source'] as const;
type Row = Record<(typeof COLS)[number], string | number | null> & { id: string; active: boolean; updated_at: string };

export async function pullFoodCatalog() {
  const sb = await anyClient();
  if (!sb) return;
  const cursor = (await db.getFirstAsync<{ value: string }>("SELECT value FROM sync_state WHERE key = 'catalog_cursor'"))?.value ?? '1970-01-01T00:00:00Z';
  const { data, error } = await sb.from('food_catalog').select('*').gt('updated_at', cursor).order('updated_at').limit(500);
  if (error || !data?.length) return;
  const t = now();
  for (const r of data as Row[]) {
    if (!r.active) continue;
    await db.runAsync(
      `INSERT INTO foods (id, ${COLS.join(', ')}, is_custom, favorite, created_at, updated_at) VALUES (?, ${COLS.map(() => '?').join(', ')}, 0, 0, ?, ?)
       ON CONFLICT(id) DO UPDATE SET ${COLS.map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = excluded.updated_at`,
      r.id, ...COLS.map((c) => r[c] ?? (c === 'fibre' ? 0 : null)), t, t,
    );
  }
  await db.runAsync("INSERT INTO sync_state (key, value) VALUES ('catalog_cursor', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (data as Row[]).at(-1)!.updated_at);
}
