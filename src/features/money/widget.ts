import { listBills, monthOverview } from '@/database/repositories/money';
import { fmtINR } from './money';
import type { WidgetItem } from '../../../modules/kaizen-bridge';

/** Money lines for the home-screen widget: month spend vs budget, then the next bill. */
export async function moneyWidgetItems(): Promise<WidgetItem[]> {
  const [m, bills] = await Promise.all([monthOverview(), listBills()]);
  const items: WidgetItem[] = [];
  if (m.total) {
    items.push({
      label: 'Left this month', value: fmtINR(Math.max(0, m.total.left), { compact: true }),
      sub: `${fmtINR(m.spent, { compact: true })} of ${fmtINR(m.total.budget, { compact: true })} · ${fmtINR(m.total.perDayLeft, { compact: true })}/day`,
      progress: m.total.pct, tone: m.total.status === 'over' ? 'bad' : m.total.status === 'warn' ? 'warn' : 'good', url: 'kaizen://money',
    });
  } else {
    items.push({ label: 'Spent this month', value: fmtINR(m.spent, { compact: true }), sub: `${fmtINR(m.spentToday, { compact: true })} today`, tone: 'accent', url: 'kaizen://money' });
  }
  const bill = bills[0];
  if (bill && bill.inDays <= 7) {
    items.push({
      label: 'Next bill', value: fmtINR(bill.amount_paise, { compact: true }),
      sub: `${bill.name} · ${bill.inDays <= 0 ? (bill.inDays < 0 ? 'overdue' : 'today') : bill.inDays === 1 ? 'tomorrow' : `in ${bill.inDays} days`}`,
      tone: bill.inDays <= 1 ? 'warn' : 'muted', url: 'kaizen://money/bills',
    });
  }
  return items;
}
