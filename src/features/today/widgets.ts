import {
  drainWidgetActions, getShared, reloadWidgets, setShared, setWidget, widgetsAvailable, type ChecklistRow, type WidgetItem,
} from '../../../modules/kaizen-bridge';
import { dayKey } from '@/database/db';
import { setLog } from '@/database/repositories/habits';
import { completeTask } from '@/database/repositories/tasks';
import { addWater } from '@/database/repositories/nutrition';
import { rescheduleNotifications } from '@/services/notifications';
import { endLive, startLive } from '@/services/live';
import { reloadAllQueries } from '@/hooks/useQuery';
import { fitnessWidgetItems, waterWidget } from '../fitness/widget';
import { attendanceWidgetItems, upcomingClasses, type UpcomingClass } from '../attendance/widget';
import { moneyWidgetItems } from '../money/widget';
import { habitsChecklist, habitsWidgetItems } from '../habits/widget';
import { tasksChecklist, tasksWidgetItems } from '../tasks/widget';

const safe = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[]);
const MAX_ROWS = 12; // the large widget shows 11; keeps the App Group payload small

/**
 * Recompute what the home-screen widgets and Siri read (iPhone only; no-op elsewhere). Each module supplies its own
 * lines, most important first. Unchanged payloads are not rewritten and their widget kind is not reloaded.
 */
export async function refreshWidgets() {
  if (!widgetsAvailable()) return;
  const [att, tasks, money, fit, habits, taskRows, habitRows, water, classes] = await Promise.all([
    safe(attendanceWidgetItems()), safe(tasksWidgetItems()), safe(moneyWidgetItems()), safe(fitnessWidgetItems()), safe(habitsWidgetItems()),
    safe(tasksChecklist()), safe(habitsChecklist()), waterWidget().catch(() => null), safe(upcomingClasses()),
  ]);
  const firsts = [att[0], tasks[0], money[0], fit[0], habits[0]].filter(Boolean) as WidgetItem[];
  const glance = [
    setWidget('small', { title: 'Kaizen', items: firsts.slice(0, 1) }),
    setWidget('medium', { title: 'Today', items: firsts.slice(0, 4) }),
    setWidget('large', {
      title: 'Today',
      items: [...att.slice(0, 2), ...tasks.slice(0, 2), ...money.slice(0, 1), ...fit.slice(0, 1), ...habits.slice(0, 1)].slice(0, 7),
    }),
  ].some(Boolean);

  const rows: ChecklistRow[] = [...taskRows, ...habitRows];
  const today = setShared('w.today', { day: dayKey(), water, rows: rows.slice(0, MAX_ROWS), more: Math.max(0, rows.length - MAX_ROWS) });
  setShared('w.classes', classes); // Siri only, no widget shows it

  const kinds = [...(glance ? ['KaizenWidget'] : []), ...(today ? ['KaizenToday'] : [])];
  if (kinds.length) reloadWidgets(kinds);
  syncClassCountdown(classes);
}

/** Lock-screen countdown for a class starting within the hour; started once per class so a dismissal sticks. */
function syncClassCountdown(classes: UpcomingClass[]) {
  const now = Date.now();
  const next = classes.find((c) => c.s > now);
  if (!next || next.s - now > 3_600_000) {
    if (!classes.some((c) => c.s <= now)) endLive('class'); // nothing in progress either: clear a finished countdown
    return;
  }
  const key = `${next.n}@${next.s}`;
  if (getShared('la.class') === key) return;
  const hhmm = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
  const started = startLive('class', {
    title: next.n, subtitle: `${hhmm(next.s)}–${hhmm(next.e)}`, start: now, end: next.s, countsDown: true, icon: 'graduationcap.fill',
  });
  if (started) setShared('la.class', key);
}

/** Apply home-screen widget and Siri taps (queued in the App Group while the app wasn't running) to SQLite. */
async function applyWidgetActions() {
  const actions = drainWidgetActions();
  for (const a of actions) {
    try {
      if (a.t === 'h' && a.id) await setLog(a.id, a.day, a.v ?? 0);
      else if (a.t === 't' && a.id) await completeTask(a.id);
      else if (a.t === 'w' && a.v) await addWater(a.v, a.day);
    } catch (e) {
      console.warn('widget action', e);
    }
  }
  if (actions.some((a) => a.t === 'h')) rescheduleNotifications(); // a ticked habit drops today's reminder
  return actions.length > 0;
}

/** App launch / foreground: catch up on widget taps, redraw widgets, refresh any screen showing the changed data. */
export async function syncWidgets() {
  if (!widgetsAvailable()) return;
  const changed = await applyWidgetActions();
  const restEnd = Number(getShared('rest.end') ?? 0);
  if (restEnd && restEnd < Date.now()) endLive('rest'); // e.g. one Siri started while the app was closed
  await refreshWidgets();
  if (changed) reloadAllQueries();
}
