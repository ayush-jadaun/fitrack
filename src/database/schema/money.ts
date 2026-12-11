// MONEY module tables (migration v17). Pure SQL strings, importable from node tests.
// Unreleased: safe to edit until the first iPhone build ships, then append-only like every migration.
// Amounts are INTEGER paise (₹1 = 100), always positive; the row's kind decides the direction.

const T = `CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)`;

const EXPENSE: [id: string, name: string, icon: string][] = [
  ['food', 'Food', 'fast-food-outline'], ['groceries', 'Groceries', 'basket-outline'],
  ['transport', 'Transport', 'bus-outline'], ['rent', 'Rent', 'home-outline'],
  ['bills', 'Bills', 'flash-outline'], ['shopping', 'Shopping', 'bag-handle-outline'],
  ['health', 'Health', 'medkit-outline'], ['education', 'Education', 'school-outline'],
  ['entertainment', 'Entertainment', 'film-outline'], ['subscriptions', 'Subscriptions', 'repeat-outline'],
  ['travel', 'Travel', 'airplane-outline'], ['gifts', 'Gifts', 'gift-outline'], ['other', 'Other', 'ellipsis-horizontal-circle-outline'],
];
const INCOME: [id: string, name: string, icon: string][] = [
  ['salary', 'Salary', 'briefcase-outline'], ['stipend', 'Stipend', 'ribbon-outline'], ['family', 'Family', 'people-outline'],
  ['freelance', 'Freelance', 'laptop-outline'], ['refund', 'Refund', 'return-down-back-outline'], ['interest', 'Interest', 'trending-up-outline'],
  ['other_in', 'Other', 'ellipsis-horizontal-circle-outline'],
];
const seed = [
  ...EXPENSE.map(([id, name, icon], i) => `('mcat_${id}','${name}','expense','${icon}',NULL,${i},0,${T},${T})`),
  ...INCOME.map(([id, name, icon], i) => `('mcat_${id}','${name}','income','${icon}',NULL,${i},0,${T},${T})`),
].join(',\n  ');

export const SCHEMA_MONEY = `
CREATE TABLE money_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'bank' CHECK (type IN ('bank','cash','card','wallet')),
  opening_paise INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE money_categories (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income')),
  icon TEXT NOT NULL DEFAULT 'pricetag-outline',
  budget_paise INTEGER,
  sort INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE money_people (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE money_bills (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'bill' CHECK (kind IN ('bill','subscription','emi')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  freq TEXT NOT NULL DEFAULT 'monthly' CHECK (freq IN ('weekly','monthly','yearly')),
  due_day INTEGER NOT NULL,
  due_month INTEGER,
  remind_days INTEGER NOT NULL DEFAULT 2,
  category_id TEXT REFERENCES money_categories(id) ON DELETE SET NULL,
  account_id TEXT REFERENCES money_accounts(id) ON DELETE SET NULL,
  last_paid_day TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE money_goals (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  target_paise INTEGER NOT NULL CHECK (target_paise > 0),
  deadline TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE money_txns (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income','transfer','lend','borrow','settle_in','settle_out')),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  account_id TEXT REFERENCES money_accounts(id) ON DELETE SET NULL,
  to_account_id TEXT REFERENCES money_accounts(id) ON DELETE SET NULL,
  category_id TEXT REFERENCES money_categories(id) ON DELETE SET NULL,
  person_id TEXT REFERENCES money_people(id) ON DELETE CASCADE,
  bill_id TEXT REFERENCES money_bills(id) ON DELETE SET NULL,
  merchant TEXT,
  note TEXT,
  day TEXT NOT NULL,
  at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','sms','import','scan','bill')),
  import_hash TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX money_txns_day ON money_txns(day);
CREATE INDEX money_txns_hash ON money_txns(import_hash);
CREATE TABLE money_goal_contribs (
  id TEXT PRIMARY KEY NOT NULL,
  goal_id TEXT NOT NULL REFERENCES money_goals(id) ON DELETE CASCADE,
  amount_paise INTEGER NOT NULL,
  day TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE money_holdings (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('sip','mf','stock','fd','gold','crypto','ppf','other')),
  invested_paise INTEGER NOT NULL DEFAULT 0,
  value_paise INTEGER NOT NULL DEFAULT 0,
  monthly_paise INTEGER,
  value_day TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE money_prefs (key TEXT PRIMARY KEY NOT NULL, value TEXT);
INSERT OR IGNORE INTO money_categories (id, name, kind, icon, budget_paise, sort, archived, created_at, updated_at) VALUES
  ${seed};
INSERT OR IGNORE INTO money_accounts (id, name, type, opening_paise, archived, sort, created_at, updated_at)
  VALUES ('macc_bank', 'Bank account', 'bank', 0, 0, 0, ${T}, ${T});
`;

/** Tables mirrored to Supabase (parent tables first) [table, primary key]. */
export const SYNCED_MONEY: [table: string, pk: string][] = [
  ['money_accounts', 'id'], ['money_categories', 'id'], ['money_people', 'id'], ['money_bills', 'id'],
  ['money_goals', 'id'], ['money_txns', 'id'], ['money_goal_contribs', 'id'], ['money_holdings', 'id'], ['money_prefs', 'key'],
];
