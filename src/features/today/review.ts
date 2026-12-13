// Weekly review card: pure week math (no RN imports; node tests). Days are local 'YYYY-MM-DD', weeks run Mon–Sun.

const parse = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd); };
const fmt = (x: Date) => `${x.getFullYear()}-${`${x.getMonth() + 1}`.padStart(2, '0')}-${`${x.getDate()}`.padStart(2, '0')}`;
export const shift = (d: string, n: number) => { const x = parse(d); x.setDate(x.getDate() + n); return fmt(x); };
/** Local midnight of a day, epoch ms (for timestamp columns). */
export const dayStartMs = (d: string) => parse(d).getTime();

export type ReviewWeek = { key: string; start: string; end: string; prevStart: string; prevEnd: string };

/**
 * The week to review on `today`: on Sunday the week ending today, on Monday the week that ended yesterday,
 * otherwise null (no card). `key` (the week's Monday) is what dismissing stores.
 */
export function reviewWeek(today: string): ReviewWeek | null {
  const dow = parse(today).getDay();
  if (dow !== 0 && dow !== 1) return null;
  const end = dow === 0 ? today : shift(today, -1);
  const start = shift(end, -6);
  return { key: start, start, end, prevStart: shift(start, -7), prevEnd: shift(start, -1) };
}

export const showReview = (today: string, dismissedKey: string | null) => {
  const w = reviewWeek(today);
  return !!w && w.key !== dismissedKey;
};

/** "+2" / "−1" / "same" against last week. */
export const diffLabel = (cur: number, prev: number) => (cur === prev ? 'same' : cur > prev ? `+${cur - prev}` : `−${prev - cur}`);

/** Percent change, rounded; null when last week was zero (no meaningful %). */
export const pctChange = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);
