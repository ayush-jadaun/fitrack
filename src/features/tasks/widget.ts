import type { ChecklistRow, WidgetItem } from '../../../modules/kaizen-bridge';
import { dayKey } from '@/database/db';
import { openTasks } from '@/database/repositories/tasks';
import { groupToday } from './logic';

const TONE = { 1: 'bad', 2: 'warn', 3: 'accent', 4: 'muted' } as const;

/** Tasks lines for the home-screen widget (most important first). Owned by the Tasks module. */
export async function tasksWidgetItems(): Promise<WidgetItem[]> {
  const { overdue, today } = groupToday(await openTasks(), dayKey());
  const all = [...overdue, ...today];
  if (!all.length) return [{ label: 'Tasks', value: 'All clear', sub: 'Nothing due today', tone: 'good', url: 'kaizen://tasks' }];
  const top = [...all].sort((a, b) => a.priority - b.priority)[0];
  return [
    {
      label: 'Tasks today', value: `${all.length} left`, sub: overdue.length ? `${overdue.length} overdue` : top.title,
      tone: overdue.length ? 'bad' : 'accent', url: 'kaizen://tasks',
    },
    { label: `Next · P${top.priority}`, value: top.title, sub: top.due_time ?? undefined, tone: TONE[top.priority], url: `kaizen://tasks/${top.id}` },
  ];
}

const RING: Record<number, string | undefined> = { 1: '#FF5A5F', 2: '#FACC15', 4: '#9A9AA2' }; // P3 uses the accent

/** Overdue and today's open tasks for the interactive widget, most important first. */
export async function tasksChecklist(): Promise<ChecklistRow[]> {
  const { overdue, today } = groupToday(await openTasks(), dayKey());
  const late = new Set(overdue.map((t) => t.id));
  return [...overdue, ...today].sort((a, b) => a.priority - b.priority).map((t) => ({
    k: 't', id: t.id, t: t.title, s: late.has(t.id) ? 'Overdue' : t.due_time ?? undefined, c: RING[t.priority], done: false,
  }));
}
