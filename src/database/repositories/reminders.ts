import { db } from '../db';

/** How many module-owned reminders are set, for the Settings → Notifications overview. One query. */
export async function reminderCounts() {
  const r = await db.getFirstAsync<{ tasks: number; habits: number; bills: number; att: number | null; attAt: string | null; classes: number }>(
    `SELECT
      (SELECT COUNT(*) FROM task_items WHERE done_at IS NULL AND (COALESCE(remind_mins, '') != '' OR remind_min IS NOT NULL)) AS tasks,
      (SELECT COUNT(*) FROM habit_habits WHERE archived = 0 AND COALESCE(reminder, '') != '') AS habits,
      (SELECT COUNT(*) FROM money_bills WHERE active = 1) AS bills,
      (SELECT remind_on FROM att_semester LIMIT 1) AS att,
      (SELECT remind_at FROM att_semester LIMIT 1) AS attAt,
      (SELECT COUNT(*) FROM att_slots) AS classes`);
  return {
    tasks: r?.tasks ?? 0, habits: r?.habits ?? 0, bills: r?.bills ?? 0,
    // attendance reminds only when a timetable exists and the switch is on (default on)
    attendance: (r?.classes ?? 0) > 0 && r?.att !== 0 ? r?.attAt ?? '17:30' : null,
  };
}
