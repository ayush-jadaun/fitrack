// Run: node src/features/money/money.test.ts
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  accountBalances, budgetPace, budgetStatus, detectSubscriptions, normName, splitBill, fmtINR, goalStatus, groupIN, monthBounds, monthlyCost, netWorth, nextDue,
  occurrenceOnOrAfter, personBalances, shiftMonth, summarize, toPaise, type Txn,
} from './money.ts';
import { guessMapping, importHash, parseBankSms, parseCSV, parseReceiptTotal, parseStatementDate, receiptMerchant, rowsToTxns } from './parse.ts';
import { SCHEMA_MONEY, SYNCED_MONEY } from '../../database/schema/money.ts';
import { SCHEMA_V2, syncTriggers } from '../../database/schema/sync.ts';
import { SCHEMA_V1 } from '../../database/schema/schema.ts';

// formatting
assert.equal(groupIN(12345678), '1,23,45,678');
assert.equal(groupIN(999), '999');
assert.equal(fmtINR(123456789), '₹12,34,567.89');
assert.equal(fmtINR(500000), '₹5,000');
assert.equal(fmtINR(-25000), '−₹250');
assert.equal(fmtINR(15000000, { compact: true }), '₹1.5 L');
assert.equal(fmtINR(1240000, { compact: true }), '₹12.4k');
assert.equal(toPaise('₹ 1,234.50'), 123450);
assert.equal(toPaise('0'), null);
assert.equal(toPaise('abc'), null);
assert.equal(toPaise('12.5'), 1250);

// balances, people, summary
const tx = (p: Partial<Txn> & Pick<Txn, 'kind' | 'amount_paise'>): Txn =>
  ({ id: Math.random().toString(), day: '2026-12-05', account_id: 'a', to_account_id: null, category_id: null, person_id: null, ...p });
const txns = [
  tx({ kind: 'income', amount_paise: 3000000 }),
  tx({ kind: 'expense', amount_paise: 25000, category_id: 'food' }),
  tx({ kind: 'transfer', amount_paise: 100000, to_account_id: 'b' }),
  tx({ kind: 'lend', amount_paise: 50000, person_id: 'rahul' }),
  tx({ kind: 'settle_in', amount_paise: 20000, person_id: 'rahul' }),
  tx({ kind: 'borrow', amount_paise: 10000, person_id: 'neha', account_id: null }),
];
const bal = accountBalances([{ id: 'a', opening_paise: 100000 }, { id: 'b', opening_paise: 0 }], txns);
assert.equal(bal.get('a'), 100000 + 3000000 - 25000 - 100000 - 50000 + 20000);
assert.equal(bal.get('b'), 100000);
const people = personBalances(txns);
assert.equal(people.get('rahul'), 30000); // rahul owes 300
assert.equal(people.get('neha'), -10000); // you owe neha 100
const s = summarize(txns);
assert.equal(s.spent, 25000);
assert.equal(s.income, 3000000);
assert.equal(s.byCategory.get('food'), 25000);
const nw = netWorth(2945000 + 100000, 500000, people);
assert.deepEqual(nw, { total: 3045000 + 500000 + 30000 - 10000, receivable: 30000, payable: 10000 });

// months & budgets
assert.deepEqual(monthBounds('2026-12-11'), { from: '2026-12-01', to: '2027-01-01', days: 31 });
assert.equal(shiftMonth('2026-01-31', 1), '2026-02-01');
const b = budgetStatus(600000, 300000, '2026-12-10'); // ₹3,000 of ₹6,000 by day 10 → projects ₹9,300
assert.equal(b.status, 'warn');
assert.equal(b.projected, 930000);
assert.equal(budgetStatus(600000, 100000, '2026-12-15').status, 'ok');
assert.equal(budgetStatus(600000, 700000, '2026-12-15').status, 'over');
// pace: ₹3,100 budget, 31-day month, day 10 → fair share ₹1,000, 22 days left (today included)
const pace = budgetPace(310000, 120000, '2026-12-10');
assert.deepEqual([pace.expected, pace.ahead, pace.daysLeft, pace.hot], [100000, 20000, 22, true]); // 20% ahead, 6% of budget
assert.equal(budgetPace(310000, 110000, '2026-12-10').hot, false, '10% ahead is fine');
assert.equal(budgetPace(310000, 14000, '2026-12-01').hot, false, 'day 1: ₹140 vs ₹100 share is 40% ahead but tiny');
assert.equal(budgetPace(310000, 50000, '2026-12-10').ahead, -50000, 'under pace is negative');
assert.equal(budgetPace(310000, 0, '2026-12-31').paceAt, 1);

// bills
const rent = { freq: 'monthly' as const, due_day: 31, due_month: null, last_paid_day: null };
assert.equal(occurrenceOnOrAfter(rent, '2027-02-10'), '2027-02-28'); // clamped to month end
assert.equal(nextDue(rent, '2026-12-11'), '2026-12-31');
assert.equal(nextDue({ ...rent, due_day: 5, last_paid_day: '2026-12-03' }, '2026-11-01'), '2027-01-05'); // paid early covers Dec 5
assert.equal(nextDue({ ...rent, due_day: 5, last_paid_day: '2026-11-05' }, '2026-11-01'), '2026-12-05'); // Dec unpaid
assert.equal(nextDue({ freq: 'yearly', due_day: 15, due_month: 3, last_paid_day: null }, '2026-12-11'), '2027-03-15');
assert.equal(occurrenceOnOrAfter({ freq: 'weekly', due_day: 1, due_month: null, last_paid_day: null }, '2026-12-11'), '2026-12-14'); // next Monday
assert.equal(monthlyCost(119900, 'yearly'), 9992);

// goals
const g = goalStatus(2000000, 8000000, '2027-06-11', '2026-12-11');
assert.equal(g.left, 6000000);
assert.equal(g.perMonth, 1000000);

// bank SMS (formats seen from Indian banks)
assert.deepEqual(parseBankSms('Sent Rs.250.00 From HDFC Bank A/C *1234 To SWIGGY On 08/12/26 Ref 634512345678 Not You? Call 18002586161'),
  { amount_paise: 25000, kind: 'expense', merchant: 'Swiggy', last4: '1234' });
const sbi = parseBankSms('Dear UPI user A/C X5678 debited by 1,499.00 on date 07Dec26 trf to AMAZON PAY Refno 512345678. If not u? call 1800111109. -SBI');
assert.equal(sbi, null); // no Rs/INR prefix: skipped rather than guessed
const card = parseBankSms('INR 1,299.00 spent on ICICI Bank Card XX9876 on 05-Dec-26 at AMAZON INDIA. Avl Lmt: INR 45,000.00.');
assert.deepEqual(card, { amount_paise: 129900, kind: 'expense', merchant: 'Amazon India', last4: '9876' });
const cr = parseBankSms('Your A/c XX1234 is credited with Rs 30,000.00 on 01-12-26 by NEFT from ACME PVT LTD. Avl Bal Rs 45,230.50');
assert.equal(cr?.kind, 'income');
assert.equal(cr?.amount_paise, 3000000);
assert.equal(parseBankSms('123456 is your OTP for txn of Rs 500 at FLIPKART'), null);
assert.equal(parseBankSms('Payment request of Rs 200 from rahul@okaxis'), null);
const upi = parseBankSms('Rs.120.00 debited from a/c **4321 on 09-12-26 to VPA chaiwala.99@ybl (UPI Ref No 123). -Kotak');
assert.equal(upi?.merchant, 'Chaiwala 99');

// receipt OCR
assert.equal(parseReceiptTotal(['CAFE COFFEE DAY', 'Cappuccino 1 x 180.00', 'Sub Total 340.00', 'CGST 2.5% 8.50', 'SGST 2.5% 8.50', 'Grand Total 357.00', 'Cash 400.00', 'Change Due 43.00']), 35700);
assert.equal(parseReceiptTotal(['DMart', 'Total Qty 7', 'TOTAL', '1,245.50', 'Savings 120.00']), 124550);
assert.equal(parseReceiptTotal(['Item 99.00', 'Item 149.00']), 14900);
assert.equal(receiptMerchant(['TAX INVOICE', 'Haldiram Snacks Pvt Ltd', 'GSTIN 07AA']), 'Haldiram Snacks Pvt Ltd');

// statement CSV (HDFC-like: preamble, separate withdrawal/deposit columns, quoted commas)
const csv = `HDFC BANK Ltd.,,,,,
Account No : 5010012345,,,,,
Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
08/12/26,UPI-SWIGGY-swiggy@hdfc,000123,08/12/26,"1,250.00",,"44,000.00"
01/12/26,NEFT CR-ACME PVT LTD,000124,01/12/26,,"30,000.00","45,250.00"
,,,,,,
`;
const rows = parseCSV(csv);
const gm = guessMapping(rows)!;
assert.equal(gm.header, 2);
assert.equal(gm.map.date, 0);
assert.equal(gm.map.debit, 4);
assert.equal(gm.map.credit, 5);
const imp = rowsToTxns(rows, gm.header, gm.map);
assert.deepEqual(imp.map((r) => [r.day, r.kind, r.amount_paise]), [['2026-12-08', 'expense', 125000], ['2026-12-01', 'income', 3000000]]);
assert.notEqual(importHash(imp[0]), importHash(imp[1]));
// single signed amount column + Dr/Cr
const csv2 = 'Txn Date;Description;Amount;Dr/Cr\n05 Dec 2026;ZOMATO;450.00;DR\n06-Dec-26;Refund;99;CR';
const r2 = parseCSV(csv2), g2 = guessMapping(r2)!;
assert.deepEqual(rowsToTxns(r2, g2.header, g2.map).map((r) => [r.day, r.kind, r.amount_paise]), [['2026-12-05', 'expense', 45000], ['2026-12-06', 'income', 9900]]);
assert.equal(parseStatementDate('2026-12-08'), '2026-12-08');
assert.equal(parseStatementDate('13/45/26'), null);

// schema smoke: creates, seeds, triggers compile, constraints hold
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
db.exec(SCHEMA_V1);
db.exec(SCHEMA_V2);
db.exec(SCHEMA_MONEY);
db.exec(syncTriggers(SYNCED_MONEY));
const cats = db.prepare("SELECT COUNT(*) AS n FROM money_categories WHERE kind = 'expense'").get() as { n: number };
assert.equal(cats.n, 13);
db.exec("INSERT INTO sync_state VALUES ('enabled','1')");
db.prepare("INSERT INTO money_txns (id, kind, amount_paise, account_id, category_id, day, at, created_at, updated_at) VALUES ('t1','expense',25000,'macc_bank','mcat_food','2026-12-11',1,1,1)").run();
assert.equal((db.prepare("SELECT COUNT(*) AS n FROM sync_changes WHERE tbl = 'money_txns'").get() as { n: number }).n, 1);
assert.throws(() => db.prepare("INSERT INTO money_txns (id, kind, amount_paise, day, at, created_at, updated_at) VALUES ('t2','expense',-5,'2026-12-11',1,1,1)").run());
assert.throws(() => db.prepare("INSERT INTO money_txns (id, kind, amount_paise, day, at, created_at, updated_at) VALUES ('t3','gift',5,'2026-12-11',1,1,1)").run());

// subscription radar
{
  const tx = (day: string, amount_paise: number, merchant: string | null, category_id: string | null = 'mcat_subscriptions', note: string | null = null) =>
    ({ day, amount_paise, merchant, note, category_id, account_id: 'macc_bank' });
  assert.equal(normName('NETFLIX.COM 8812*'), 'netflix com');
  const txns = [
    // monthly Netflix (price went 499 -> 649; the 649 run is 3 long)
    tx('2026-08-05', 49900, 'Netflix'), tx('2026-09-05', 64900, 'Netflix'), tx('2026-10-05', 64900, 'NETFLIX'), tx('2026-11-05', 65900, 'Netflix'),
    // weekly milk via note, slight variation
    tx('2026-11-22', 42000, null, 'mcat_groceries', 'Milk 2L'), tx('2026-11-29', 44000, null, 'mcat_groceries', 'milk 2l'), tx('2026-12-06', 42000, null, 'mcat_groceries', 'Milk 2l'),
    // only two weekly: not enough
    tx('2026-12-01', 10000, 'Chai'), tx('2026-12-08', 10000, 'Chai'),
    // irregular food orders
    tx('2026-11-01', 30000, 'Swiggy', 'mcat_food'), tx('2026-11-09', 31000, 'Swiggy', 'mcat_food'), tx('2026-11-28', 29000, 'Swiggy', 'mcat_food'),
    // yearly domain
    tx('2025-03-10', 99900, 'Namecheap'), tx('2026-03-12', 99900, 'Namecheap'),
    // stopped gym (last paid in August)
    tx('2026-06-01', 150000, 'Gym'), tx('2026-07-01', 150000, 'Gym'), tx('2026-08-01', 150000, 'Gym'),
    // already a bill
    tx('2026-10-15', 29900, 'Spotify'), tx('2026-11-15', 29900, 'Spotify'),
    // amount jumps too much between the two
    tx('2026-10-20', 10000, 'Jio'), tx('2026-11-20', 30000, 'Jio'),
  ];
  const found = detectSubscriptions(txns, '2026-12-13', ['Spotify Premium'], new Set());
  assert.deepEqual(found.map((f) => [f.name, f.freq, f.count, f.next]), [
    ['Netflix', 'monthly', 3, '2026-12-05'], // overdue next date is fine: still recent
    ['Milk 2l', 'weekly', 3, '2026-12-13'],
    ['Namecheap', 'yearly', 2, '2027-03-12'],
  ]);
  const nf = found[0];
  assert.equal(nf.amount_paise, 65900);
  assert.equal(nf.due_day, 5);
  assert.equal(nf.due_month, null);
  assert.equal(nf.key, 'netflix|mcat_subscriptions');
  assert.equal(found[1].due_day, 0); // Sunday
  assert.equal(found[2].due_month, 3);
  assert.equal(detectSubscriptions(txns, '2026-12-13', ['Spotify Premium'], new Set([nf.key])).length, 2);
}

// split a bill
{
  // ₹1000 between me + 2 friends: 333.33 each, me 333.34
  assert.deepEqual(splitBill(100000, 2, true), { shares: [33333, 33333], me: 33334, error: null });
  // without me: friends split it, remainder (1 paisa) stays on me
  assert.deepEqual(splitBill(100001, 2, false), { shares: [50000, 50000], me: 1, error: null });
  assert.deepEqual(splitBill(90000, 3, true), { shares: [22500, 22500, 22500], me: 22500, error: null });
  const sum = (r: ReturnType<typeof splitBill>) => r.shares.reduce((a, b) => a + b, 0) + r.me;
  for (const [t, n] of [[1, 3], [99999, 7], [12345, 4]]) assert.equal(sum(splitBill(t, n, true)), t);
  assert.deepEqual(splitBill(100000, 2, true, [40000, null]), { shares: [40000, 0], me: 60000, error: null });
  assert.ok(splitBill(100000, 2, true, [60000, 50000]).error);
  assert.deepEqual(splitBill(50000, 0, true), { shares: [], me: 50000, error: null });
}

console.log('money.test: all passed');
