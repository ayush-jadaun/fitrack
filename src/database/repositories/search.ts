import { db } from '../db';
import { getKV, setKV } from './kv';
import { KINDS, buildQuery, pushRecent, type Kind, type Row } from '@/features/search/query';

/** One page of one group. Empty when the query has no searchable words. */
export async function searchGroup(kind: Kind, q: string, limit: number, offset = 0): Promise<Row[]> {
  const b = buildQuery(kind, q, limit, offset);
  return b ? db.getAllAsync<Row>(b.sql, ...b.params) : [];
}

/** First `limit` hits of every group, one query per group in parallel. A failing group is just empty. */
export async function searchAll(q: string, limit = 5) {
  const pages = await Promise.all(KINDS.map((k) => searchGroup(k, q, limit).catch(() => [] as Row[])));
  return KINDS.map((kind, i) => ({ kind, rows: pages[i], total: pages[i][0]?.total ?? 0 })).filter((g) => g.total > 0);
}

const RECENT = 'search.recent';
export const recentSearches = async (): Promise<string[]> => {
  try { return JSON.parse((await getKV(RECENT)) ?? '[]'); } catch { return []; }
};
export async function addRecentSearch(q: string) {
  const next = pushRecent(await recentSearches(), q);
  await setKV(RECENT, JSON.stringify(next));
  return next;
}
export const clearRecentSearches = () => setKV(RECENT, '[]');
