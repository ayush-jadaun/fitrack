import { habitRemindersFor } from '@/database/repositories/habits';
import { attendanceReminders } from '@/database/repositories/attendance';
import { taskReminders } from '@/database/repositories/tasks';
import { moneyReminders } from '@/database/repositories/money';

export type ModuleReminder = { time: string; title: string; body: string }; // time = HH:MM local

/**
 * Reminders owned by the Kaizen modules, for one day. The notification scheduler cancels and rebuilds
 * everything each time, so every module plugs in here instead of scheduling on its own.
 */
export async function moduleRemindersFor(day: string): Promise<ModuleReminder[]> {
  const sources: Promise<ModuleReminder[]>[] = [habitRemindersFor(day)];
  const lists = await Promise.all(sources.map((p) => p.catch(() => [] as ModuleReminder[])));
  return lists.flat();
}

export type TimedReminder = { when: number; title: string; body: string }; // when = epoch ms

/** Module reminders with exact times over the next `days` days. */
export async function moduleTimedReminders(days: number): Promise<TimedReminder[]> {
  const sources: Promise<TimedReminder[]>[] = [attendanceReminders(days), taskReminders(days), moneyReminders(days)];
  const lists = await Promise.all(sources.map((p) => p.catch(() => [] as TimedReminder[])));
  return lists.flat();
}
