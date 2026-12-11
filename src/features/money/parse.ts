// Money: text parsers (no RN imports; node tests). Bank SMS → transaction, receipt OCR → total, statement CSV → rows.

const AMOUNT = /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i;
const BARE_AMOUNT = /(?<![\d.])(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})|\d+\.\d{2}|\d{1,7})(?![\d])/g;
const paise = (s: string) => Math.round(Number(s.replace(/,/g, '')) * 100);

export type SmsTxn = { amount_paise: number; kind: 'expense' | 'income'; merchant: string | null; last4: string | null };

/**
 * Bank / UPI / card SMS → amount, direction, merchant. Returns null for OTPs, payment requests,
 * reminders and anything without a clear debit/credit (better to skip than to log garbage).
 */
export function parseBankSms(text: string): SmsTxn | null {
  const t = text.replace(/\s+/g, ' ').trim();
  if (/\b(otp|one time password|requested|request from|will be debited|is due|due on|due date|minimum due|e-?mandate)\b/i.test(t)) return null;
  const m = t.match(AMOUNT);
  if (!m) return null;
  const amount_paise = paise(m[1]);
  if (!(amount_paise > 0)) return null;
  const debit = /\b(debited|spent|paid|sent|withdrawn|purchase|txn of|transferred|dr\b)/i.test(t);
  const credit = /\b(credited|received|deposited|refund(ed)?|cr\b|added to)/i.test(t);
  if (debit === credit) {
    // "debited ... credited to X" style messages: whichever comes first is ours
    const d = t.search(/debited|spent|paid|sent|withdrawn/i), c = t.search(/credited|received|deposited/i);
    if (d < 0 && c < 0) return null;
    return { amount_paise, kind: d >= 0 && (c < 0 || d < c) ? 'expense' : 'income', merchant: merchantOf(t), last4: last4Of(t) };
  }
  return { amount_paise, kind: debit ? 'expense' : 'income', merchant: merchantOf(t), last4: last4Of(t) };
}

function last4Of(t: string) {
  const m = t.match(/(?:a\/c|ac|acct|account|card)\s*(?:no\.?)?\s*(?:ending\s*(?:with)?\s*)?[x*]*\s*(\d{3,4})\b/i);
  return m ? m[1] : null;
}

function merchantOf(t: string) {
  const vpa = t.match(/\b(?:to|from)\s+(?:vpa\s+)?([a-z0-9._-]+@[a-z]+)/i);
  const named = t.match(/\b(?:at|to|from|towards)\s+(?!a\/c|ac\b|acct|account|your|vpa\b)([A-Za-z][A-Za-z0-9&.' -]{1,40}?)(?=\s+(?:on|via|ref|upi|using|avl|available|txn|for|if)\b|[.,;]|$)/i);
  const raw = named?.[1] ?? vpa?.[1] ?? null;
  if (!raw) return null;
  const clean = raw.replace(/@.*$/, '').replace(/[._-]+/g, ' ').trim();
  return clean ? clean.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\B\w+/g, (w) => w.toLowerCase()) : null;
}

const TOTAL = /(grand\s*total|net\s*(?:amount|payable|total)|amount\s*payable|total\s*(?:amount|payable|due|rs|inr)?|to\s*pay|bill\s*amount|amount\s*due|payable)/i;
const NOT_TOTAL = /(sub\s*-?\s*total|total\s*(?:qty|quantity|items?|savings|saved|discount|tax|gst|mrp)|savings|discount|cgst|sgst|igst|vat|cess|round\s*off|tender|change\s*due|balance)/i;
const WEIGHT = (line: string) => (/grand\s*total/i.test(line) ? 3 : /(net|payable|to\s*pay|amount\s*due)/i.test(line) ? 2 : 1);

function amountsIn(line: string) {
  const out: number[] = [];
  const cur = line.match(AMOUNT);
  if (cur) out.push(paise(cur[1]));
  for (const m of line.matchAll(BARE_AMOUNT)) {
    // skip things that look like dates, times, phone numbers or quantities without decimals in a total line
    if (/\d{1,2}[:/]\d{1,2}/.test(line.slice(Math.max(0, (m.index ?? 0) - 3), (m.index ?? 0) + m[0].length + 3))) continue;
    out.push(paise(m[1]));
  }
  return out.filter((p) => p > 0 && p < 1e9);
}

/** OCR text of a receipt (lines or blocks, top to bottom) → the bill total in paise, or null. */
export function parseReceiptTotal(lines: string[]): number | null {
  const ls = lines.flatMap((l) => l.split(/\n/)).map((l) => l.trim()).filter(Boolean);
  let best: { w: number; i: number; v: number } | null = null;
  ls.forEach((line, i) => {
    if (!TOTAL.test(line) || NOT_TOTAL.test(line)) return;
    let vals = amountsIn(line.replace(TOTAL, ' '));
    if (!vals.length && ls[i + 1]) vals = amountsIn(ls[i + 1]); // OCR often splits "TOTAL" and "450.00"
    if (!vals.length) return;
    const v = Math.max(...vals);
    const w = WEIGHT(line);
    if (!best || w > best.w || (w === best.w && i >= best.i)) best = { w, i, v };
  });
  if (best) return (best as { v: number }).v;
  // fallback: the largest decimal amount on the receipt
  const decimals = ls.flatMap((l) => (NOT_TOTAL.test(l) ? [] : [...l.matchAll(/\d[\d,]*\.\d{2}\b/g)].map((m) => paise(m[0]))));
  return decimals.length ? Math.max(...decimals) : null;
}

/** First line that looks like a shop name (for the merchant field). */
export function receiptMerchant(lines: string[]): string | null {
  const l = lines.flatMap((x) => x.split(/\n/)).map((x) => x.trim())
    .find((x) => /[a-z]{3,}/i.test(x) && !/(tax|invoice|bill|gst|date|time|phone|tel|cash|receipt|www|@)/i.test(x) && x.length <= 40);
  return l ?? null;
}

// ---------- statement CSV ----------

/** RFC-4180-ish CSV: quotes, escaped quotes, commas/newlines inside quotes, CRLF. Also accepts ; or tab separators. */
export function parseCSV(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export type Mapping = { date: number; desc: number; debit: number; credit: number; amount: number; type: number };
const find = (h: string[], re: RegExp, not?: RegExp) => h.findIndex((x) => re.test(x) && !(not && not.test(x)));

/** Locate the header row (banks put account details above it) and guess which column is which. -1 = absent. */
export function guessMapping(rows: string[][]): { header: number; map: Mapping } | null {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const h = rows[r].map((x) => x.toLowerCase());
    let date = find(h, /date/, /value\s*date/); // prefer the transaction date over the value date
    if (date < 0) date = find(h, /date/);
    if (date < 0) continue;
    const map: Mapping = {
      date,
      desc: find(h, /(narration|description|particulars|details|remarks|merchant)/),
      debit: find(h, /(withdrawal|debit|\bdr\b|paid out|money out)/, /(dr\s*\/\s*cr|cr\s*\/\s*dr)/),
      credit: find(h, /(deposit|credit|\bcr\b|paid in|money in)/, /(dr\s*\/\s*cr|cr\s*\/\s*dr|credit card)/),
      amount: find(h, /amount/, /(withdrawal|deposit|debit|credit)/),
      type: find(h, /(dr\s*\/\s*cr|cr\s*\/\s*dr|^type$|txn type|transaction type)/),
    };
    if (map.debit >= 0 || map.credit >= 0 || map.amount >= 0) return { header: r, map };
  }
  return null;
}

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const fullYear = (y: number) => (y < 100 ? 2000 + y : y);
const two = (n: number) => String(n).padStart(2, '0');

/** Indian statement dates (day first): 08/12/2026, 08-12-26, 2026-12-08, 08 Dec 2026, 08-Dec-26 → '2026-12-08'. */
export function parseStatementDate(s: string): string | null {
  const x = s.trim();
  let m = x.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${two(+m[2])}-${two(+m[3])}`;
  m = x.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m && +m[2] <= 12) return `${fullYear(+m[3])}-${two(+m[2])}-${two(+m[1])}`;
  m = x.match(/^(\d{1,2})[\s/-]([a-z]{3,4})[a-z]*[\s/,-]+(\d{2,4})/i);
  if (m && MON[m[2].toLowerCase()]) return `${fullYear(+m[3])}-${two(MON[m[2].toLowerCase()])}-${two(+m[1])}`;
  return null;
}

export type ImportRow = { day: string; amount_paise: number; kind: 'expense' | 'income'; desc: string };

const money = (s: string | undefined) => {
  if (!s) return 0;
  const neg = /^\s*-|\(.*\)|\bdr\b/i.test(s);
  const v = Number(s.replace(/[^\d.]/g, ''));
  return Number.isFinite(v) ? Math.round(v * 100) * (neg ? -1 : 1) : 0;
};

/** Data rows → transactions. Separate debit/credit columns, or one signed amount (+ optional Dr/Cr column). */
export function rowsToTxns(rows: string[][], header: number, map: Mapping): ImportRow[] {
  const out: ImportRow[] = [];
  for (const r of rows.slice(header + 1)) {
    const day = parseStatementDate(r[map.date] ?? '');
    if (!day) continue;
    const desc = (map.desc >= 0 ? r[map.desc] : '') || '';
    let signed = 0;
    if (map.debit >= 0 || map.credit >= 0) {
      const dr = Math.abs(money(r[map.debit])), cr = Math.abs(money(r[map.credit]));
      signed = cr - dr;
    } else if (map.amount >= 0) {
      signed = money(r[map.amount]);
      const ty = map.type >= 0 ? (r[map.type] ?? '').toLowerCase() : '';
      if (/^d|debit|dr/.test(ty)) signed = -Math.abs(signed);
      else if (/^c|credit|cr/.test(ty)) signed = Math.abs(signed);
    }
    if (!signed) continue;
    out.push({ day, amount_paise: Math.abs(signed), kind: signed < 0 ? 'expense' : 'income', desc: desc.replace(/\s+/g, ' ').trim() });
  }
  return out;
}

/** Stable key to skip rows already imported (same day, direction, amount and description). */
export const importHash = (r: { day: string; kind: string; amount_paise: number; desc: string }) =>
  `${r.day}|${r.kind}|${r.amount_paise}|${r.desc.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24)}`;
