import type { Sound } from './notifications';

export type ModuleReminder = { time: string; title: string; body: string; sound?: Sound; url?: string }; // time = HH:MM local
export type TimedReminder = { when: number; title: string; body: string; sound?: Sound; url?: string }; // url = where a tap opens // when = epoch ms
const tag = <T extends object>(sound: Sound) => (xs: T[]) => xs.map((x) => ({ ...x, sound }));

// Module repositories call rescheduleNotifications(), which calls back into here: load them lazily so the
// notifications <-> repositories import cycle never leaves a half-initialised module.
const repos = () => ({
  habits: require('@/database/repositories/habits') as typeof import('@/database/repositories/habits'),
  attendance: require('@/database/repositories/attendance') as typeof import('@/database/repositories/attendance'),
  tasks: require('@/database/repositories/tasks') as typeof import('@/database/repositories/tasks'),
  money: require('@/database/repositories/money') as typeof import('@/database/repositories/money'),
});

const settle = async <T,>(ps: Promise<T[]>[]) => (await Promise.all(ps.map((p) => p.catch(() => [] as T[])))).flat();

/**
 * Reminders owned by the Kaizen modules, for one day (HH:MM times). The notification scheduler cancels and
 * rebuilds everything each time, so every module plugs in here instead of scheduling on its own.
 */
export async function moduleRemindersFor(day: string): Promise<ModuleReminder[]> {
  const r = repos();
  return settle<ModuleReminder>([r.habits.habitRemindersFor(day).then(tag('rin'))]);
}

/** Module reminders with exact times over the next `days` days (attendance, tasks, bills). */
export async function moduleTimedReminders(days: number): Promise<TimedReminder[]> {
  const r = repos();
  return settle<TimedReminder>([
    r.attendance.attendanceReminders(days).then(tag('kane')), r.tasks.taskReminders(days).then(tag('chime')), r.money.moneyReminders(days).then(tag('coin')),
  ]);
}
