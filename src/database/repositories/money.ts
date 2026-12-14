import { db, dayKey, now, uuid } from '@/database/db';
import { line } from '@/services/copy';
import {
  accountBalances, addDays, budgetPace, budgetStatus, detectSubscriptions, fmtINR, goalStatus, monthBounds, netWorth, nextDue, personBalances, summarize,
  type Bill, type Kind, type SubCandidate, type Txn,
} from '@/features/money/money';
import { importHash, type ImportRow } from '@/features/money/parse';
import { restore, snapshot } from './undo';

export type Account = { id: string; name: string; type: 'bank' | 'cash' | 'card' | 'wallet'; opening_paise: number; archived: number; sort: number };
export type Category = { id: string; name: string; kind: 'expense' | 'income'; icon: string; budget_paise: number | null; sort: number; archived: number };
export type Person = { id: string; name: string };
export type BillRow = Bill & {
  id: string; name: string; kind: 'bill' | 'subscription' | 'emi'; amount_paise: number; remind_days: number;
  category_id: string | null; account_id: string | null; active: number; created_at: number;
};
export type Goal = { id: string; name: string; target_paise: number; deadline: string | null; archived: number };
export type Holding = {
  id: string; name: string; kind: 'sip' | 'mf' | 'stock' | 'fd' | 'gold' | 'crypto' | 'ppf' | 'other';
  invested_paise: number; value_paise: number; monthly_paise: number | null; value_day: string | null; archived: number;
};
export type TxnRow = Txn & {
  merchant: string | null; note: string | null; at: number; source: string; bill_id: string | null;
  category_name: string | null; category_icon: string | null; account_name: string | null; to_account_name: string | null; person_name: string | null;
};
export type TxnInput = {
  kind: Kind; amount_paise: number; account_id?: string | null; to_account_id?: string | null; category_id?: string | null;
  person_id?: string | null; bill_id?: string | null; merchant?: string | null; note?: string | null; day?: string;
  source?: 'manual' | 'sms' | 'import' | 'scan' | 'bill'; import_hash?: string | null;
};

// ---------- prefs ----------
export const getPref = async (key: string) =>
  (await db.getFirstAsync<{ value: string | null }>('SELECT value FROM money_prefs WHERE key = ?', key))?.value ?? null;
export const setPref = (key: string, value: string | null) =>
  db.runAsync('INSERT INTO money_prefs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);

// ---------- accounts ----------
const allTxns = () => db.getAllAsync<Txn>('SELECT id, kind, amount_paise, day, account_id, to_account_id, category_id, person_id FROM money_txns');

export async function listAccounts(includeArchived = false) {
  const [accounts, txns] = await Promise.all([
    db.getAllAsync<Account>(`SELECT * FROM money_accounts ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY sort, created_at`),
    allTxns(),
  ]);
  const bal = accountBalances(accounts, txns);
  return accounts.map((a) => ({ ...a, balance: bal.get(a.id) ?? a.opening_paise }));
}
export async function saveAccount(a: { id?: string; name: string; type: Account['type']; opening_paise: number }) {
  const t = now();
  if (a.id) await db.runAsync('UPDATE money_accounts SET name = ?, type = ?, opening_paise = ?, updated_at = ? WHERE id = ?', a.name, a.type, a.opening_paise, t, a.id);
  else await db.runAsync('INSERT INTO money_accounts (id, name, type, opening_paise, archived, sort, created_at, updated_at) VALUES (?,?,?,?,0,?,?,?)', uuid(), a.name, a.type, a.opening_paise, t, t, t);
}
const setFlag = async (table: string, col: string, v: number, id: string) => { await db.runAsync(`UPDATE ${table} SET ${col} = ?, updated_at = ? WHERE id = ?`, v, now(), id); };
/** Archive; resolves to its undo. */
export const archiveAccount = async (id: string) => { await setFlag('money_accounts', 'archived', 1, id); return () => setFlag('money_accounts', 'archived', 0, id); };

// ---------- categories ----------
export const listCategories = (kind?: Category['kind']) =>
  db.getAllAsync<Category>(`SELECT * FROM money_categories WHERE archived = 0 ${kind ? 'AND kind = ?' : ''} ORDER BY kind, sort, name`, ...(kind ? [kind] : []));
export async function saveCategory(c: { id?: string; name: string; kind: Category['kind']; icon?: string }) {
  const t = now();
  if (c.id) await db.runAsync('UPDATE money_categories SET name = ?, icon = COALESCE(?, icon), updated_at = ? WHERE id = ?', c.name, c.icon ?? null, t, c.id);
  else await db.runAsync('INSERT INTO money_categories (id, name, kind, icon, budget_paise, sort, archived, created_at, updated_at) VALUES (?,?,?,?,NULL,99,0,?,?)', uuid(), c.name, c.kind, c.icon ?? 'pricetag-outline', t, t);
}
export const setBudget = (id: string, paise: number | null) => db.runAsync('UPDATE money_categories SET budget_paise = ?, updated_at = ? WHERE id = ?', paise, now(), id);
export const archiveCategory = async (id: string) => { await setFlag('money_categories', 'archived', 1, id); return () => setFlag('money_categories', 'archived', 0, id); };

// ---------- people ----------
export async function listPeople() {
  const [people, txns] = await Promise.all([db.getAllAsync<Person>('SELECT id, name FROM money_people ORDER BY name'), allTxns()]);
  const bal = personBalances(txns);
  return people.map((p) => ({ ...p, balance: bal.get(p.id) ?? 0 })).sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
}
export async function addPerson(name: string) {
  const found = await db.getFirstAsync<{ id: string }>('SELECT id FROM money_people WHERE lower(name) = lower(?)', name.trim());
  if (found) return found.id;
  const id = uuid(), t = now();
  await db.runAsync('INSERT INTO money_people (id, name, created_at, updated_at) VALUES (?,?,?,?)', id, name.trim(), t, t);
  return id;
}
/** Deletes the person and (cascade) their history; resolves to its undo. */
export async function deletePerson(id: string) {
  const [p, txns] = await Promise.all([snapshot('money_people', 'id = ?', id), snapshot('money_txns', 'person_id = ?', id)]);
  await db.runAsync('DELETE FROM money_people WHERE id = ?', id);
  return async () => { await restore('money_people', p); await restore('money_txns', txns); };
}

// ---------- transactions ----------
export async function addTxn(i: TxnInput) {
  const id = uuid(), t = now();
  await db.runAsync(
    `INSERT INTO money_txns (id, kind, amount_paise, account_id, to_account_id, category_id, person_id, bill_id, merchant, note, day, at, source, import_hash, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, i.kind, i.amount_paise, i.account_id ?? null, i.to_account_id ?? null, i.category_id ?? null, i.person_id ?? null, i.bill_id ?? null,
    i.merchant?.trim() || null, i.note?.trim() || null, i.day ?? dayKey(), t, i.source ?? 'manual', i.import_hash ?? null, t, t,
  );
  return id;
}
export async function updateTxn(id: string, i: TxnInput) {
  await db.runAsync(
    `UPDATE money_txns SET kind = ?, amount_paise = ?, account_id = ?, to_account_id = ?, category_id = ?, person_id = ?, merchant = ?, note = ?, day = ?, updated_at = ? WHERE id = ?`,
    i.kind, i.amount_paise, i.account_id ?? null, i.to_account_id ?? null, i.category_id ?? null, i.person_id ?? null,
    i.merchant?.trim() || null, i.note?.trim() || null, i.day ?? dayKey(), now(), id,
  );
}
/** Resolves to its undo. */
export async function deleteTxn(id: string) {
  const rows = await snapshot('money_txns', 'id = ?', id);
  await db.runAsync('DELETE FROM money_txns WHERE id = ?', id);
  return () => restore('money_txns', rows);
}

const TXN_SELECT = `SELECT t.*, c.name AS category_name, c.icon AS category_icon, a.name AS account_name, a2.name AS to_account_name, p.name AS person_name
  FROM money_txns t LEFT JOIN money_categories c ON c.id = t.category_id LEFT JOIN money_accounts a ON a.id = t.account_id
  LEFT JOIN money_accounts a2 ON a2.id = t.to_account_id LEFT JOIN money_people p ON p.id = t.person_id`;

export const getTxn = (id: string) => db.getFirstAsync<TxnRow>(`${TXN_SELECT} WHERE t.id = ?`, id);

export function listTxns(f: { from?: string; to?: string; kind?: Kind; categoryId?: string; accountId?: string; personId?: string; q?: string; limit?: number } = {}) {
  const w: string[] = [], args: (string | number)[] = [];
  if (f.from) { w.push('t.day >= ?'); args.push(f.from); }
  if (f.to) { w.push('t.day < ?'); args.push(f.to); }
  if (f.kind) { w.push('t.kind = ?'); args.push(f.kind); }
  if (f.categoryId) { w.push('t.category_id = ?'); args.push(f.categoryId); }
  if (f.accountId) { w.push('(t.account_id = ? OR t.to_account_id = ?)'); args.push(f.accountId, f.accountId); }
  if (f.personId) { w.push('t.person_id = ?'); args.push(f.personId); }
  if (f.q) { w.push("(t.merchant LIKE ? OR t.note LIKE ? OR c.name LIKE ?)"); const q = `%${f.q}%`; args.push(q, q, q); }
  return db.getAllAsync<TxnRow>(`${TXN_SELECT} ${w.length ? `WHERE ${w.join(' AND ')}` : ''} ORDER BY t.day DESC, t.at DESC LIMIT ${f.limit ?? 500}`, ...args);
}

/** Recent merchants with the category last used for each (quick add suggestions). */
export const recentMerchants = (limit = 8) =>
  db.getAllAsync<{ merchant: string; category_id: string | null; n: number }>(
    `SELECT merchant, (SELECT category_id FROM money_txns t2 WHERE t2.merchant = t.merchant ORDER BY at DESC LIMIT 1) AS category_id, COUNT(*) AS n
     FROM money_txns t WHERE merchant IS NOT NULL AND kind = 'expense' AND at > ? GROUP BY lower(merchant) ORDER BY MAX(at) DESC LIMIT ?`,
    now() - 90 * 86_400_000, limit,
  );
export const categoryForMerchant = async (merchant: string) =>
  (await db.getFirstAsync<{ category_id: string | null }>(
    "SELECT category_id FROM money_txns WHERE lower(merchant) = lower(?) AND category_id IS NOT NULL ORDER BY at DESC LIMIT 1", merchant.trim(),
  ))?.category_id ?? null;
/** Categories ordered by how often you use them (quick add shows the top ones first). */
export const categoryUsage = async (kind: Category['kind']) =>
  db.getAllAsync<Category & { n: number }>(
    `SELECT c.*, (SELECT COUNT(*) FROM money_txns t WHERE t.category_id = c.id AND t.at > ?) AS n FROM money_categories c
     WHERE c.archived = 0 AND c.kind = ? ORDER BY n DESC, c.sort`, now() - 60 * 86_400_000, kind,
  );

/**
 * Split a bill in one transaction, the same way as by hand: the full expense paid by you, plus a "Lent" with
 * no money moved (account_id NULL) for each friend's share, so People balances pick it up.
 */
export async function saveSplit(s: {
  total: number; category_id: string; note: string; account_id: string | null; day?: string; shares: { person_id: string; amount_paise: number }[];
}) {
  const day = s.day ?? dayKey();
  await db.withTransactionAsync(async () => {
    await addTxn({ kind: 'expense', amount_paise: s.total, account_id: s.account_id, category_id: s.category_id, note: s.note, day });
    for (const x of s.shares) {
      if (x.amount_paise > 0) await addTxn({ kind: 'lend', amount_paise: x.amount_paise, account_id: null, person_id: x.person_id, note: s.note || 'Split', day });
    }
  });
}

// ---------- month overview ----------
export async function monthOverview(day = dayKey()) {
  const { from, to } = monthBounds(day);
  const [txns, cats, overall] = await Promise.all([listTxns({ from, to, limit: 5000 }), listCategories('expense'), getPref('monthly_budget')]);
  const sum = summarize(txns);
  const today = dayKey();
  const ref = today >= from && today < to ? today : addDays(to, -1); // past months are judged at month end
  const budgets = cats.filter((c) => c.budget_paise).map((c) => {
    const spent = sum.byCategory.get(c.id) ?? 0;
    return { ...c, spent, ...budgetStatus(c.budget_paise!, spent, ref), pace: budgetPace(c.budget_paise!, spent, ref) };
  }).sort((a, b) => b.pct - a.pct);
  const totalBudget = overall ? Number(overall) : budgets.reduce((a, b) => a + (b.budget_paise ?? 0), 0);
  const top = [...sum.byCategory.entries()].map(([id, v]) => ({ id, v, cat: cats.find((c) => c.id === id) })).sort((a, b) => b.v - a.v);
  // the category furthest ahead of pace (this month only): the Money tab's gentle nudge
  const hot = ref === today ? budgets.filter((b) => b.pace.hot && b.status !== 'over').sort((a, b) => b.pace.ahead - a.pace.ahead)[0] ?? null : null;
  return {
    from, to, txns, ...sum, budgets, top, hot,
    total: totalBudget ? { budget: totalBudget, ...budgetStatus(totalBudget, sum.spent, ref) } : null,
    spentToday: txns.filter((t) => t.day === today && t.kind === 'expense').reduce((a, t) => a + t.amount_paise, 0),
  };
}

// ---------- bills ----------
export async function listBills() {
  const bills = await db.getAllAsync<BillRow>('SELECT * FROM money_bills WHERE active = 1 ORDER BY name');
  const today = dayKey();
  return bills.map((b) => {
    const due = nextDue(b, dayKey(b.created_at));
    const inDays = Math.round((new Date(`${due}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86_400_000);
    return { ...b, due, inDays };
  }).sort((a, b) => a.due.localeCompare(b.due));
}
export async function saveBill(b: Omit<BillRow, 'id' | 'active' | 'created_at' | 'last_paid_day'> & { id?: string; last_paid_day?: string | null }) {
  const t = now(), id = b.id ?? uuid();
  if (b.id) {
    await db.runAsync(
      'UPDATE money_bills SET name = ?, kind = ?, amount_paise = ?, freq = ?, due_day = ?, due_month = ?, remind_days = ?, category_id = ?, account_id = ?, updated_at = ? WHERE id = ?',
      b.name, b.kind, b.amount_paise, b.freq, b.due_day, b.due_month, b.remind_days, b.category_id, b.account_id, t, b.id,
    );
  } else {
    await db.runAsync(
      `INSERT INTO money_bills (id, name, kind, amount_paise, freq, due_day, due_month, remind_days, category_id, account_id, last_paid_day, active, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
      id, b.name, b.kind, b.amount_paise, b.freq, b.due_day, b.due_month, b.remind_days, b.category_id, b.account_id, b.last_paid_day ?? null, t, t,
    );
  }
  return id;
}
/** Soft delete; resolves to its undo. */
export async function deleteBill(id: string) {
  await setFlag('money_bills', 'active', 0, id);
  return () => setFlag('money_bills', 'active', 1, id);
}
/** Pay a bill: logs the expense and moves the next due date on. Resolves to its undo. */
export async function payBill(b: BillRow, day = dayKey()) {
  const id = await addTxn({
    kind: 'expense', amount_paise: b.amount_paise, account_id: b.account_id, category_id: b.category_id ?? (b.kind === 'subscription' ? 'mcat_subscriptions' : 'mcat_bills'),
    bill_id: b.id, merchant: b.name, day, source: 'bill',
  });
  await db.runAsync('UPDATE money_bills SET last_paid_day = ?, updated_at = ? WHERE id = ?', day, now(), b.id);
  return async () => {
    await db.runAsync('DELETE FROM money_txns WHERE id = ?', id);
    await db.runAsync('UPDATE money_bills SET last_paid_day = ?, updated_at = ? WHERE id = ?', b.last_paid_day, now(), b.id);
  };
}

// ---------- subscription radar ----------
const IGNORED_SUBS = 'subs_ignored';
const ignoredSubs = async () => new Set<string>(JSON.parse((await getPref(IGNORED_SUBS)) ?? '[]'));

/** Repeating expenses from the last ~13 months that look like subscriptions and aren't a bill yet. */
export async function subscriptionCandidates() {
  const today = dayKey();
  const [txns, bills, ignored] = await Promise.all([
    db.getAllAsync<{ amount_paise: number; day: string; merchant: string | null; note: string | null; category_id: string | null; account_id: string | null }>(
      "SELECT amount_paise, day, merchant, note, category_id, account_id FROM money_txns WHERE kind = 'expense' AND bill_id IS NULL AND day >= ?",
      addDays(today, -400)),
    db.getAllAsync<{ name: string }>('SELECT name FROM money_bills WHERE active = 1'),
    ignoredSubs(),
  ]);
  return detectSubscriptions(txns, today, bills.map((b) => b.name), ignored);
}
/** Resolves to its undo. */
export async function ignoreSubscription(key: string) {
  const edit = async (add: boolean) => {
    const s = await ignoredSubs();
    if (add) s.add(key); else s.delete(key);
    await setPref(IGNORED_SUBS, JSON.stringify([...s]));
  };
  await edit(true);
  return () => edit(false);
}
/**
 * Track a detected subscription as a bill; the last payment counts as paid so the next reminder is for the next one.
 * Resolves to its undo (the new bill has no payments of its own, so it is simply removed).
 */
export async function trackSubscription(c: SubCandidate) {
  const id = await saveBill({
    name: c.name, kind: 'subscription', amount_paise: c.amount_paise, freq: c.freq, due_day: c.due_day, due_month: c.due_month,
    remind_days: 2, category_id: 'mcat_subscriptions', account_id: c.account_id, last_paid_day: c.last,
  });
  return async () => { await db.runAsync('DELETE FROM money_bills WHERE id = ?', id); };
}

/**
 * Bill reminders for the shared notification scheduler (src/services/moduleReminders.ts): `remind_days`
 * before and on the due day at 09:00, within the next `days` days. Paid bills have already moved to their
 * next due date, so they don't remind.
 */
export async function moneyReminders(days = 3): Promise<{ when: number; title: string; body: string; url: string }[]> {
  const out: { when: number; title: string; body: string; url: string }[] = [];
  const nowMs = Date.now(), until = nowMs + days * 86_400_000;
  for (const b of await listBills()) {
    const plan: [number, string][] = [[0, 'today']];
    if (b.remind_days > 0) plan.unshift([b.remind_days, b.remind_days === 1 ? 'tomorrow' : `in ${b.remind_days} days`]);
    for (const [offset, due] of plan) {
      const when = new Date(`${addDays(b.due, -offset)}T09:00:00`).getTime();
      if (when <= nowMs + 60_000 || when > until) continue;
      out.push({ when, ...line('bill', { name: b.name, due, amount: fmtINR(b.amount_paise) }), url: '/money/bills' });
    }
  }
  return out;
}

// ---------- goals ----------
export async function listGoals() {
  const goals = await db.getAllAsync<Goal & { saved: number }>(
    'SELECT g.*, COALESCE((SELECT SUM(amount_paise) FROM money_goal_contribs c WHERE c.goal_id = g.id), 0) AS saved FROM money_goals g WHERE archived = 0 ORDER BY created_at',
  );
  const today = dayKey();
  return goals.map((g) => ({ ...g, ...goalStatus(g.saved, g.target_paise, g.deadline, today) }));
}
export async function saveGoal(g: { id?: string; name: string; target_paise: number; deadline: string | null }) {
  const t = now();
  if (g.id) await db.runAsync('UPDATE money_goals SET name = ?, target_paise = ?, deadline = ?, updated_at = ? WHERE id = ?', g.name, g.target_paise, g.deadline, t, g.id);
  else await db.runAsync('INSERT INTO money_goals (id, name, target_paise, deadline, archived, created_at, updated_at) VALUES (?,?,?,?,0,?,?)', uuid(), g.name, g.target_paise, g.deadline, t, t);
}
/** Deletes the goal and (cascade) its contributions; resolves to its undo. */
export async function deleteGoal(id: string) {
  const [g, contribs] = await Promise.all([snapshot('money_goals', 'id = ?', id), snapshot('money_goal_contribs', 'goal_id = ?', id)]);
  await db.runAsync('DELETE FROM money_goals WHERE id = ?', id);
  return async () => { await restore('money_goals', g); await restore('money_goal_contribs', contribs); };
}
export async function contribute(goalId: string, paise: number, note?: string) {
  const t = now();
  await db.runAsync('INSERT INTO money_goal_contribs (id, goal_id, amount_paise, day, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?)', uuid(), goalId, paise, dayKey(), note ?? null, t, t);
}

// ---------- investments & net worth ----------
export const listHoldings = () => db.getAllAsync<Holding>('SELECT * FROM money_holdings WHERE archived = 0 ORDER BY value_paise DESC');
export async function saveHolding(h: { id?: string; name: string; kind: Holding['kind']; invested_paise: number; value_paise: number; monthly_paise: number | null }) {
  const t = now();
  if (h.id) {
    await db.runAsync('UPDATE money_holdings SET name = ?, kind = ?, invested_paise = ?, value_paise = ?, monthly_paise = ?, value_day = ?, updated_at = ? WHERE id = ?',
      h.name, h.kind, h.invested_paise, h.value_paise, h.monthly_paise, dayKey(), t, h.id);
  } else {
    await db.runAsync('INSERT INTO money_holdings (id, name, kind, invested_paise, value_paise, monthly_paise, value_day, archived, created_at, updated_at) VALUES (?,?,?,?,?,?,?,0,?,?)',
      uuid(), h.name, h.kind, h.invested_paise, h.value_paise, h.monthly_paise, dayKey(), t, t);
  }
}
/** Soft delete; resolves to its undo. */
export const deleteHolding = async (id: string) => { await setFlag('money_holdings', 'archived', 1, id); return () => setFlag('money_holdings', 'archived', 0, id); };

export async function netWorthData() {
  const [accounts, holdings, people] = await Promise.all([listAccounts(), listHoldings(), listPeople()]);
  const cash = accounts.reduce((a, b) => a + b.balance, 0);
  const invested = holdings.reduce((a, h) => a + h.invested_paise, 0);
  const value = holdings.reduce((a, h) => a + h.value_paise, 0);
  return { accounts, holdings, people, cash, invested, value, ...netWorth(cash, value, people.map((p) => p.balance)) };
}

// ---------- statement import ----------
/** Splits parsed rows into new ones and likely duplicates (same hash, or same day + direction + amount already logged). */
export async function previewImport(rows: ImportRow[]) {
  if (!rows.length) return { fresh: [] as (ImportRow & { hash: string })[], dupes: 0 };
  const days = rows.map((r) => r.day).sort();
  const existing = await db.getAllAsync<{ day: string; kind: string; amount_paise: number; import_hash: string | null }>(
    'SELECT day, kind, amount_paise, import_hash FROM money_txns WHERE day >= ? AND day <= ?', days[0], days[days.length - 1],
  );
  const hashes = new Set(existing.map((e) => e.import_hash).filter(Boolean));
  const loose = new Map<string, number>();
  for (const e of existing) { const k = `${e.day}|${e.kind}|${e.amount_paise}`; loose.set(k, (loose.get(k) ?? 0) + 1); }
  const fresh: (ImportRow & { hash: string })[] = [];
  let dupes = 0;
  for (const r of rows) {
    const hash = importHash(r);
    const k = `${r.day}|${r.kind}|${r.amount_paise}`;
    if (hashes.has(hash)) { dupes++; continue; }
    if ((loose.get(k) ?? 0) > 0) { loose.set(k, loose.get(k)! - 1); dupes++; continue; } // logged by hand / SMS already
    hashes.add(hash);
    fresh.push({ ...r, hash });
  }
  return { fresh, dupes };
}
export async function importRows(rows: (ImportRow & { hash: string })[], accountId: string) {
  await db.withTransactionAsync(async () => {
    for (const r of rows) {
      const category = r.kind === 'expense' ? await categoryForMerchant(r.desc) : null;
      await addTxn({
        kind: r.kind, amount_paise: r.amount_paise, account_id: accountId, category_id: category ?? (r.kind === 'expense' ? 'mcat_other' : 'mcat_other_in'),
        merchant: r.desc.slice(0, 60), day: r.day, source: 'import', import_hash: r.hash,
      });
    }
  });
  return rows.length;
}
