import { habitsWithStatus } from '@/database/repositories/habits';
import { streakLabel } from './logic';
import type { ChecklistRow, WidgetItem } from '../../../modules/kaizen-bridge';

/** Habits lines for the home-screen widget: today's progress, then the longest active streak. */
export async function habitsWidgetItems(): Promise<WidgetItem[]> {
  const list = (await habitsWithStatus()).filter((h) => h.due);
  if (!list.length) return [];
  const doable = list.filter((h) => h.kind !== 'quit');
  const done = doable.filter((h) => h.done).length;
  const items: WidgetItem[] = [];
  if (doable.length) {
    items.push({
      label: 'Habits', value: `${done}/${doable.length}`, sub: done === doable.length ? 'All done today' : `${doable.length - done} left today`,
      progress: done / doable.length, tone: done === doable.length ? 'good' : 'accent', url: 'kaizen://habits',
    });
  }
  const top = [...list].sort((a, b) => b.streak - a.streak)[0];
  if (top?.streak) items.push({ label: top.name, value: streakLabel(top.kind, top.streak), sub: `best ${top.best}`, tone: 'good', url: `kaizen://habits/${top.id}` });
  return items;
}

/** Today's tickable habits for the interactive widget (quit habits aren't ticked off, so they're left out). */
export async function habitsChecklist(): Promise<ChecklistRow[]> {
  return (await habitsWithStatus()).filter((h) => h.due && h.kind !== 'quit').map((h) => ({
    k: 'h', id: h.id, t: h.name, s: h.kind === 'count' ? h.progress : undefined, c: h.color,
    v: h.kind === 'count' ? h.target : 1, done: h.done,
  }));
}
