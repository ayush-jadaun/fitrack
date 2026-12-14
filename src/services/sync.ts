import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Storage from 'expo-sqlite/kv-store';
import { db } from '@/database/db';
import { SYNCED } from '@/database/schema/sync';

// Optional, opt-in cloud sync to the user's OWN Supabase project (free tier is plenty).
// Server side: one generic RLS-protected table, see supabase/schema.sql.
// Local side: SQLite triggers queue changes in sync_changes; push = upload queue, pull = apply remote rows newer than cursor.

type Cfg = { url: string; anonKey: string };
type Remote = { tbl: string; pk: string; data: Record<string, unknown> | null; deleted: boolean; changed_at: number; server_at: string };

const PK = Object.fromEntries(SYNCED);
const ORDER = SYNCED.map(([t]) => t);
let client: SupabaseClient | null = null;
let clientUrl = '';

const state = async (k: string) => (await db.getFirstAsync<{ value: string | null }>('SELECT value FROM sync_state WHERE key = ?', k))?.value ?? null;
const setState = (k: string, v: string | null) =>
  db.runAsync('INSERT INTO sync_state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, v);
const clearState = (k: string) => db.runAsync('DELETE FROM sync_state WHERE key = ?', k);

/** Built-in project (EXPO_PUBLIC_* at build time) so a fresh install can log straight in. */
export const DEFAULT_CFG: Cfg | null = process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_KEY
  ? { url: process.env.EXPO_PUBLIC_SUPABASE_URL.replace(/\/$/, ''), anonKey: process.env.EXPO_PUBLIC_SUPABASE_KEY }
  : null;

export async function getSyncConfig(): Promise<Cfg | null> {
  const raw = await state('config');
  return raw ? (JSON.parse(raw) as Cfg) : null;
}

function supa(cfg: Cfg) {
  if (!client || clientUrl !== cfg.url) {
    client = createClient(cfg.url, cfg.anonKey, {
      auth: { storage: Storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
    clientUrl = cfg.url;
  }
  return client;
}

/** Signed-in Supabase client (sync login), or null. Used by server features such as AI chat. */
export async function signedInClient(): Promise<SupabaseClient | null> {
  const cfg = (await getSyncConfig()) ?? DEFAULT_CFG;
  if (!cfg) return null;
  const sb = supa(cfg);
  return (await sb.auth.getSession()).data.session ? sb : null;
}

/** Any configured client (signed in or not), for public reads like the food catalog. */
export async function anyClient(): Promise<SupabaseClient | null> {
  const cfg = (await getSyncConfig()) ?? DEFAULT_CFG;
  return cfg ? supa(cfg) : null;
}

export async function syncStatus() {
  const cfg = await getSyncConfig();
  const enabled = !!(await db.getFirstAsync("SELECT 1 FROM sync_state WHERE key = 'enabled'"));
  const pending = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sync_changes'))?.n ?? 0;
  const email = cfg ? (await supa(cfg).auth.getSession()).data.session?.user.email ?? null : null;
  return { cfg, enabled, pending, email, lastSync: await state('last_sync') };
}

/** Sign in (or create the account on first use) and turn sync on.
 *  pullOnly: a fresh install logging in. Its blank defaults are not uploaded, so the account's data wins. */
export async function enableSync(cfg: Cfg, email: string, password: string, { pullOnly = false } = {}) {
  const sb = supa(cfg);
  let res = await sb.auth.signInWithPassword({ email, password });
  if (res.error && pullOnly) throw res.error; // logging in: never create an account by accident
  if (res.error) {
    const up = await sb.auth.signUp({ email, password });
    if (up.error) throw new Error(res.error.message);
    if (!up.data.session) throw new Error('Account created. Confirm the email Supabase sent you (or disable email confirmation in Supabase Auth settings), then tap Enable again.');
    res = await sb.auth.signInWithPassword({ email, password });
    if (res.error) throw res.error;
  }
  await setState('config', JSON.stringify(cfg));
  const first = !(await state('ever_enabled'));
  await setState('enabled', '1');
  await setState('ever_enabled', '1');
  if (first) {
    // joining an account that already has data: take the cloud's copy first, so its rows (settings included)
    // win over this device's fresh defaults; then local-only rows are uploaded below
    await pull(sb);
  }
  if (first && !pullOnly) {
    // queue every existing row once so the cloud gets a full copy
    await db.withTransactionAsync(async () => {
      for (const [t, pk] of SYNCED) {
        const where = t === 'settings' ? " WHERE key = 'app'" : '';
        await db.runAsync(`INSERT INTO sync_changes (tbl, pk, at) SELECT '${t}', ${pk}, ? FROM ${t}${where}`, Date.now());
      }
    });
  }
  return syncNow();
}

export async function disableSync(signOut = true) {
  await clearState('enabled');
  await db.runAsync('DELETE FROM sync_changes');
  const cfg = await getSyncConfig();
  if (cfg && signOut) await supa(cfg).auth.signOut().catch(() => {});
}

let running: Promise<string> | null = null;
/** Push local changes, then pull remote ones. Concurrent calls share one run. */
export function syncNow(): Promise<string> {
  running ??= doSync().finally(() => { running = null; });
  return running;
}

async function doSync(): Promise<string> {
  const cfg = await getSyncConfig();
  if (!cfg || !(await db.getFirstAsync("SELECT 1 FROM sync_state WHERE key = 'enabled'"))) return 'off';
  const sb = supa(cfg);
  if (!(await sb.auth.getSession()).data.session) throw new Error('Signed out. Enable sync again to sign in.');
  const pushed = await push(sb);
  const pulled = await pull(sb);
  await setState('last_sync', new Date().toISOString());
  return `↑${pushed} ↓${pulled}`;
}

async function push(sb: SupabaseClient) {
  const changes = await db.getAllAsync<{ seq: number; tbl: string; pk: string; at: number }>('SELECT * FROM sync_changes ORDER BY seq LIMIT 5000');
  if (!changes.length) return 0;
  const latest = new Map<string, { tbl: string; pk: string; at: number }>();
  for (const c of changes) latest.set(`${c.tbl}|${c.pk}`, c);
  const rows: { tbl: string; pk: string; data: unknown; deleted: boolean; changed_at: number }[] = [];
  const skipped: number[] = [];
  for (const c of latest.values()) {
    if (!PK[c.tbl]) continue;
    const row = await db.getFirstAsync<Record<string, unknown>>(`SELECT * FROM ${c.tbl} WHERE ${PK[c.tbl]} = ?`, c.pk);
    if (c.tbl === 'runs' && row && row.status !== 'completed') {
      // in-progress runs sync once finished; keep this change queued
      skipped.push(...changes.filter((x) => x.tbl === 'runs' && x.pk === c.pk).map((x) => x.seq));
      continue;
    }
    if (c.tbl === 'runs' && row) {
      // embed raw GPS samples so the route survives on other devices
      row.gps = await db.getAllAsync('SELECT segment, lat, lon, alt, accuracy, speed, ts FROM gps_points WHERE run_id = ? ORDER BY ts', c.pk);
    }
    rows.push({ tbl: c.tbl, pk: c.pk, data: row, deleted: !row, changed_at: c.at });
  }
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await sb.rpc('fitos_push', { rows: rows.slice(i, i + 200) });
    if (error) throw new Error(`Push failed: ${error.message}`);
  }
  const maxSeq = changes[changes.length - 1].seq;
  await db.runAsync(
    `DELETE FROM sync_changes WHERE seq <= ? ${skipped.length ? `AND seq NOT IN (${skipped.join(',')})` : ''}`, maxSeq,
  );
  return rows.length;
}

const columnsCache = new Map<string, Set<string>>();
async function columns(tbl: string) {
  if (!columnsCache.has(tbl)) {
    const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${tbl})`);
    columnsCache.set(tbl, new Set(cols.map((c) => c.name)));
  }
  return columnsCache.get(tbl)!;
}

async function pull(sb: SupabaseClient) {
  let cursor = (await state('pull_cursor')) ?? '1970-01-01T00:00:00Z';
  let applied = 0;
  for (;;) {
    const { data, error } = await sb.from('fitos_rows').select('tbl, pk, data, deleted, changed_at, server_at')
      .gt('server_at', cursor).order('server_at').limit(500);
    if (error) throw new Error(`Pull failed: ${error.message}`);
    const batch = (data ?? []) as Remote[];
    if (!batch.length) break;
    batch.sort((a, b) => ORDER.indexOf(a.tbl) - ORDER.indexOf(b.tbl));
    await setState('applying', '1');
    try {
      await db.withTransactionAsync(async () => {
        await db.execAsync('PRAGMA defer_foreign_keys = ON');
        for (const r of batch) if (await applyRow(r)) applied++;
      });
    } finally {
      await clearState('applying');
    }
    cursor = batch.reduce((m, r) => (r.server_at > m ? r.server_at : m), cursor);
    await setState('pull_cursor', cursor);
    if (batch.length < 500) break;
  }
  return applied;
}

async function applyRow(r: Remote) {
  const pk = PK[r.tbl];
  if (!pk) return false;
  // local edit newer than remote wins (it will be pushed next time)
  const local = await db.getFirstAsync<{ at: number }>('SELECT MAX(at) AS at FROM sync_changes WHERE tbl = ? AND pk = ?', r.tbl, r.pk);
  if (local?.at && local.at > r.changed_at) return false;
  if (r.deleted || !r.data) {
    await db.runAsync(`DELETE FROM ${r.tbl} WHERE ${pk} = ?`, r.pk);
    return true;
  }
  const cols = await columns(r.tbl);
  const { gps, ...data } = r.data as Record<string, unknown> & { gps?: Record<string, number | null>[] };
  const keys = Object.keys(data).filter((k) => cols.has(k)); // only known columns: never trust remote keys as SQL
  const vals = keys.map((k) => data[k] as string | number | null);
  await db.runAsync(
    `INSERT INTO ${r.tbl} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})
     ON CONFLICT(${pk}) DO UPDATE SET ${keys.filter((k) => k !== pk).map((k) => `${k} = excluded.${k}`).join(', ')}`,
    ...vals,
  );
  if (r.tbl === 'runs' && Array.isArray(gps)) {
    const n = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM gps_points WHERE run_id = ?', r.pk))?.n ?? 0;
    if (n !== gps.length) {
      await db.runAsync('DELETE FROM gps_points WHERE run_id = ?', r.pk);
      for (const p of gps) {
        await db.runAsync('INSERT INTO gps_points (run_id, segment, lat, lon, alt, accuracy, speed, ts) VALUES (?,?,?,?,?,?,?,?)',
          r.pk, p.segment, p.lat, p.lon, p.alt, p.accuracy, p.speed, p.ts);
      }
    }
  }
  return true;
}
