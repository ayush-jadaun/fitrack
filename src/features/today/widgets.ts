import { reloadWidgets, setWidget, widgetsAvailable, type WidgetItem } from '../../../modules/kaizen-bridge';
import { fitnessWidgetItems } from '../fitness/widget';
import { attendanceWidgetItems } from '../attendance/widget';
import { moneyWidgetItems } from '../money/widget';
import { habitsWidgetItems } from '../habits/widget';
import { tasksWidgetItems } from '../tasks/widget';

const safe = (p: Promise<WidgetItem[]>) => p.catch(() => [] as WidgetItem[]);

/**
 * Recompute what the home-screen widget shows (iPhone only; no-op elsewhere). Each module supplies its own lines,
 * most important first; the widget sizes take the top lines from each in a fixed order.
 */
export async function refreshWidgets() {
  if (!widgetsAvailable()) return;
  const [att, tasks, money, fit, habits] = await Promise.all([
    safe(attendanceWidgetItems()), safe(tasksWidgetItems()), safe(moneyWidgetItems()), safe(fitnessWidgetItems()), safe(habitsWidgetItems()),
  ]);
  const firsts = [att[0], tasks[0], money[0], fit[0], habits[0]].filter(Boolean) as WidgetItem[];
  setWidget('small', { title: 'Kaizen', items: firsts.slice(0, 1) });
  setWidget('medium', { title: 'Today', items: firsts.slice(0, 4) });
  setWidget('large', {
    title: 'Today',
    items: [...att.slice(0, 2), ...tasks.slice(0, 2), ...money.slice(0, 1), ...fit.slice(0, 1), ...habits.slice(0, 1)].slice(0, 7),
  });
  reloadWidgets();
}
