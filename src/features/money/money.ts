// Money: pure helpers (no RN imports; node tests). Amounts are integer paise; days are 'YYYY-MM-DD'.

export type Kind = 'expense' | 'income' | 'transfer' | 'lend' | 'borrow' | 'settle_in' | 'settle_out';
export type Txn = {
  id: string; kind: Kind; amount_paise: number; day: string;
  account_id: string | null; to_account_id: string | null; category_id: string | null; person_id: string | null;
};
export const KIND_LABEL: Record<Kind, string> = {
  expense: 'Expense', income: 'Income', transfer: 'Transfer', lend: 'Lent', borrow: 'Borrowed',
  settle_in: 'Got back', settle_out: 'Paid back',
};

/** "1,23,45,678" — Indian digit grouping (last 3, then pairs). */
export function groupIN(n: number) {
  const s = String(Math.trunc(Math.abs(n)));
  if (s.length <= 3) return s;
  const head = s.slice(0, -3), tail = s.slice(-3);
  return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${tail}`;
}

/** ₹ with Indian grouping. compact: ₹12.4k, ₹1.5 L, ₹2.1 Cr. Paise shown only when non-zero (or decimals: true). */
export function fmtINR(paise: number, opts: { compact?: boolean; sign?: boolean; decimals?: boolean } = {}) {
  const neg = paise < 0, abs = Math.abs(paise);
  const rupees = abs / 100;
  let body: string;
  if (opts.compact && rupees >= 1e7) body = `${trim(rupees / 1e7)} Cr`;
  else if (opts.compact && rupees >= 1e5) body = `${trim(rupees / 1e5)} L`;
  else if (opts.compact && rupees >= 1e4) body = `${trim(rupees / 1e3)}k`;
  else {
    const p = Math.round(abs) % 100;
    body = groupIN(Math.floor(Math.round(abs) / 100)) + (opts.decimals || p ? `.${String(p).padStart(2, '0')}` : '');
  }
  return `${neg ? '−' : opts.sign ? '+' : ''}₹${body}`;
}
const trim = (x: number) => (Math.round(x * 10) / 10).toString();

/** "₹ 1,234.50" / "1234" / "12.5" → paise. null for empty, zero, negative or junk. */
export function toPaise(input: string | number | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).replace(/[₹,\s]|rs\.?|inr/gi, '');
  if (!/^\d*\.?\d+$/.test(s)) return null;
  const p = Math.round(Number(s) * 100);
  return p > 0 ? p : null;
}

/** Signed effect of a transaction on one account. */
export function accountDelta(t: Txn, accountId: string) {
  let d = 0;
  if (t.account_id === accountId) {
    if (t.kind === 'income' || t.kind === 'borrow' || t.kind === 'settle_in') d += t.amount_paise;
    else d -= t.amount_paise; // expense, transfer out, lend, settle_out
  }
  if (t.kind === 'transfer' && t.to_account_id === accountId) d += t.amount_paise;
  return d;
}

export function accountBalances(accounts: { id: string; opening_paise: number }[], txns: Txn[]) {
  const out = new Map(accounts.map((a) => [a.id, a.opening_paise]));
  for (const t of txns) for (const id of new Set([t.account_id, t.to_account_id])) {
    if (id && out.has(id)) out.set(id, out.get(id)! + accountDelta(t, id));
  }
  return out;
}

/** Per person, positive = they owe you, negative = you owe them. */
export function personBalances(txns: Txn[]) {
  const out = new Map<string, number>();
  for (const t of txns) {
    if (!t.person_id) continue;
    const s = t.kind === 'lend' || t.kind === 'settle_out' ? 1 : t.kind === 'borrow' || t.kind === 'settle_in' ? -1 : 0;
    if (s) out.set(t.person_id, (out.get(t.person_id) ?? 0) + s * t.amount_paise);
  }
  return out;
}

/** Spending and income for a set of transactions (transfers and IOUs don't count). */
export function summarize(txns: Txn[]) {
  let spent = 0, income = 0;
  const byCategory = new Map<string, number>();
  for (const t of txns) {
    if (t.kind === 'expense') {
      spent += t.amount_paise;
      const k = t.category_id ?? 'none';
      byCategory.set(k, (byCategory.get(k) ?? 0) + t.amount_paise);
    } else if (t.kind === 'income') income += t.amount_paise;
  }
  return { spent, income, net: income - spent, byCategory };
}

// ---------- dates ----------
const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
export const daysBetween = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000);
export const daysInMonth = (y: number, m1: number) => new Date(y, m1, 0).getDate();
/** First day and first day of next month for 'YYYY-MM' of the given day. */
export function monthBounds(day: string) {
  const [y, m] = day.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { from: `${y}-${pad(m)}-01`, to: next, days: daysInMonth(y, m) };
}
export const shiftMonth = (day: string, n: number) => {
  const d = parseDay(day); d.setDate(1); d.setMonth(d.getMonth() + n); return ymd(d);
};

/** Budget pace: spent vs budget, with a straight-line projection to month end. */
export function budgetStatus(budget: number, spent: number, day: string) {
  const { days } = monthBounds(day);
  const dom = Number(day.slice(8, 10));
  const projected = dom > 0 ? Math.round((spent / dom) * days) : spent;
  const left = budget - spent;
  const daysLeft = days - dom + 1;
  const status: 'ok' | 'warn' | 'over' = spent > budget ? 'over' : spent >= budget * 0.8 || projected > budget ? 'warn' : 'ok';
  return { pct: budget > 0 ? spent / budget : 0, left, projected, perDayLeft: left > 0 ? Math.floor(left / daysLeft) : 0, status };
}

// ---------- bills ----------
export type Bill = { freq: 'weekly' | 'monthly' | 'yearly'; due_day: number; due_month: number | null; last_paid_day: string | null };

/** First occurrence of the bill on or after `day`. weekly: due_day = weekday 0–6; monthly/yearly: day of month (clamped). */
export function occurrenceOnOrAfter(b: Bill, day: string): string {
  const d = parseDay(day);
  if (b.freq === 'weekly') {
    const diff = (b.due_day - d.getDay() + 7) % 7;
    return addDays(day, diff);
  }
  const at = (y: number, m1: number) => `${y}-${pad(m1)}-${pad(Math.min(b.due_day, daysInMonth(y, m1)))}`;
  const y = d.getFullYear(), m = d.getMonth() + 1;
  if (b.freq === 'yearly') {
    const dm = b.due_month ?? 1;
    const c = at(y, dm);
    return c >= day ? c : at(y + 1, dm);
  }
  const c = at(y, m);
  return c >= day ? c : m === 12 ? at(y + 1, 1) : at(y, m + 1);
}

const EARLY: Record<Bill['freq'], number> = { weekly: 3, monthly: 10, yearly: 30 };

/**
 * Next unpaid due date. Paying up to a few days early covers that occurrence. Without any payment
 * the first due date is counted from `since` (when the bill was added), so new bills aren't overdue.
 */
export function nextDue(b: Bill, since: string): string {
  if (!b.last_paid_day) return occurrenceOnOrAfter(b, since);
  const covered = occurrenceOnOrAfter(b, addDays(b.last_paid_day, -EARLY[b.freq]));
  return occurrenceOnOrAfter(b, addDays(covered, 1));
}

/** Monthly equivalent of a recurring amount (for "subscriptions cost ₹X / month"). */
export const monthlyCost = (amount: number, freq: Bill['freq']) =>
  freq === 'monthly' ? amount : freq === 'weekly' ? Math.round((amount * 52) / 12) : Math.round(amount / 12);

// ---------- goals & net worth ----------
export function goalStatus(saved: number, target: number, deadline: string | null, today: string) {
  const left = Math.max(0, target - saved);
  const months = deadline ? Math.max(1, Math.ceil(daysBetween(today, deadline) / 30.4)) : null;
  return { pct: target > 0 ? Math.min(1, saved / target) : 0, left, perMonth: months ? Math.ceil(left / months) : null, overdue: !!deadline && deadline < today && left > 0 };
}

export function netWorth(accountTotal: number, holdingsValue: number, people: Map<string, number> | number[]) {
  const vals = Array.isArray(people) ? people : [...people.values()];
  const receivable = vals.filter((v) => v > 0).reduce((a, b) => a + b, 0);
  const payable = -vals.filter((v) => v < 0).reduce((a, b) => a + b, 0);
  return { total: accountTotal + holdingsValue + receivable - payable, receivable, payable };
}
