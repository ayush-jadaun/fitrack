import { db, dayKey, now, uuid } from '@/database/db';
import { line } from '@/services/copy';
import {
  FROZEN, addDays, bestStreak, completionRate, currentStreak, daysBetween, streakNudge, todayState, type HabitKind, type LogMap,
} from '@/features/habits/logic';
import { restore, snapshot } from './undo';

export type Habit = {
  id: string; name: string; kind: HabitKind; icon: string; color: string; target: number; unit: string | null;
  days: string; reminder: string | null; start_day: string; sort: number; archived: number;
};
export type HabitInput = Omit<Habit, 'id' | 'sort' | 'archived' | 'start_day'> & { id?: string; start_day?: string };

export const listHabits = (archived = false) =>
  db.getAllAsync<Habit>('SELECT * FROM habit_habits WHERE archived = ? ORDER BY sort, created_at', archived ? 1 : 0);
export const getHabit = (id: string) => db.getFirstAsync<Habit>('SELECT * FROM habit_habits WHERE id = ?', id);

export async function saveHabit(h: HabitInput) {
  const t = now();
  if (h.id) {
    await db.runAsync(
      'UPDATE habit_habits SET name = ?, kind = ?, icon = ?, color = ?, target = ?, unit = ?, days = ?, reminder = ?, updated_at = ? WHERE id = ?',
      h.name, h.kind, h.icon, h.color, h.target, h.unit, h.days, h.reminder, t, h.id,
    );
    return h.id;
  }
  const id = uuid();
  const sort = (await db.getFirstAsync<{ n: number }>('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM habit_habits'))?.n ?? 0;
  await db.runAsync(
    `INSERT INTO habit_habits (id, name, kind, icon, color, target, unit, days, reminder, start_day, sort, archived, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?,?)`,
    id, h.name, h.kind, h.icon, h.color, h.target, h.unit, h.days, h.reminder, h.start_day ?? dayKey(), sort, t, t,
  );
  return id;
}

export const setArchived = (id: string, archived: boolean) =>
  db.runAsync('UPDATE habit_habits SET archived = ?, updated_at = ? WHERE id = ?', archived ? 1 : 0, now(), id);
/** Deletes the habit and (cascade) its history; resolves to its undo. */
export async function deleteHabit(id: string) {
  const [h, logs] = await Promise.all([snapshot('habit_habits', 'id = ?', id), snapshot('habit_logs', 'habit_id = ?', id)]);
  await db.runAsync('DELETE FROM habit_habits WHERE id = ?', id);
  return async () => { await restore('habit_habits', h); await restore('habit_logs', logs); };
}

/** Swap a habit with its neighbour in the visible order (dir -1 = up). */
export async function moveHabit(id: string, dir: -1 | 1) {
  const list = await listHabits();
  const i = list.findIndex((h) => h.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  const t = now();
  await db.withTransactionAsync(async () => {
    for (const [k, h] of list.entries()) if (h.sort !== k) await db.runAsync('UPDATE habit_habits SET sort = ?, updated_at = ? WHERE id = ?', k, t, h.id);
  });
}

/** One row per habit per day (id = habit:day). value <= 0 removes the day. */
export async function setLog(habitId: string, day: string, value: number) {
  if (value <= 0) return db.runAsync('DELETE FROM habit_logs WHERE id = ?', `${habitId}:${day}`);
  const t = now();
  await db.runAsync(
    `INSERT INTO habit_logs (id, habit_id, day, value, created_at, updated_at) VALUES (?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    `${habitId}:${day}`, habitId, day, value, t, t,
  );
}

/** Mark a missed day as frozen (see canFreeze): the streak carries over it. Clear it with setLog(…, 0). */
export async function freezeDay(habitId: string, day: string) {
  const t = now();
  await db.runAsync(
    `INSERT INTO habit_logs (id, habit_id, day, value, created_at, updated_at) VALUES (?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    `${habitId}:${day}`, habitId, day, FROZEN, t, t,
  );
}

export async function logMap(habitId: string): Promise<LogMap> {
  const rows = await db.getAllAsync<{ day: string; value: number }>('SELECT day, value FROM habit_logs WHERE habit_id = ?', habitId);
  return new Map(rows.map((r) => [r.day, r.value]));
}

async function allLogs(): Promise<Map<string, LogMap>> {
  const rows = await db.getAllAsync<{ habit_id: string; day: string; value: number }>(
    'SELECT l.habit_id, l.day, l.value FROM habit_logs l JOIN habit_habits h ON h.id = l.habit_id WHERE h.archived = 0',
  );
  const m = new Map<string, LogMap>();
  for (const r of rows) {
    if (!m.has(r.habit_id)) m.set(r.habit_id, new Map());
    m.get(r.habit_id)!.set(r.day, r.value);
  }
  return m;
}

export type HabitStatus = Habit & ReturnType<typeof todayState> & { logs: LogMap; streak: number; best: number; rate: number };

/** Every active habit with today's state, streaks and 30-day completion rate. */
export async function habitsWithStatus(today = dayKey()): Promise<HabitStatus[]> {
  const [habits, logs] = await Promise.all([listHabits(), allLogs()]);
  return habits.map((h) => {
    const l = logs.get(h.id) ?? new Map();
    return {
      ...h, ...todayState(h, l, today), logs: l,
      streak: currentStreak(h, l, today), best: bestStreak(h, l, today), rate: completionRate(h, l, today),
    };
  });
}

/**
 * Reminders to schedule on `day` (habits with a reminder time, due that day, not already done today), plus the
 * 21:00 streak-protection nudge. Plugged into rescheduleNotifications so they survive its cancel-and-rebuild.
 */
export async function habitRemindersFor(day: string) {
  const today = dayKey();
  const all = await habitsWithStatus(today);
  const list = all.filter((h) => h.reminder);
  const out: { time: string; title: string; body: string; url: string }[] = [];
  for (const h of list) {
    if (day === today && h.done && h.kind !== 'quit') continue;
    const due = h.kind === 'quit' || h.kind === 'weekly' || h.days.includes(String(new Date(`${day}T12:00:00`).getDay()));
    if (!due) continue;
    const v = { name: h.name, streak: h.streak, next: h.streak + 1, target: `${h.target}${h.unit ? ` ${h.unit}` : ''}` };
    const m = h.kind === 'quit' ? line('habitQuit', v)
      : h.kind === 'count' ? line('habitCount', v)
      : h.kind === 'weekly' ? { title: `📅 ${h.name}`, body: `${h.progress}. The week isn’t over yet.` }
      : h.streak >= 2 ? line('habitStreak', v) : line('habit', v);
    out.push({ time: h.reminder!, ...m, url: `/habits/${h.id}` });
  }
  // 21:00 streak protection: today for real; tomorrow assuming today gets done (rebuilt on every open/log anyway)
  const ahead = daysBetween(today, day);
  if (ahead <= 1) {
    const wd = String(new Date(`${day}T12:00:00`).getDay());
    const nudge = streakNudge(ahead === 0 ? all : all.map((h) => ({
      ...h, done: false, due: h.days.includes(wd), streak: h.due && !h.done ? h.streak + 1 : h.streak,
    })));
    if (nudge) out.push({ time: '21:00', ...nudge, url: '/habits' });
  }
  return out;
}

/** Days (oldest first) for the history heatmap, ending today. */
export const lastDays = (n: number, today = dayKey()) => Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
