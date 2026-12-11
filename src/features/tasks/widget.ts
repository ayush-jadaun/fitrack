import type { WidgetItem } from '../../../modules/kaizen-bridge';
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
