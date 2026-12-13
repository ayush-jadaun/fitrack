import { db, dayKey, now, uuid } from '../db';
import { addDays, advanceRecurrence, nextOccurrence, parseReminds, reminderAt, type Priority, type Recur } from '@/features/tasks/logic';
import { rescheduleNotifications } from '@/services/notifications';

export type Project = { id: string; name: string; color: string; order_index: number; open: number };
export type Task = {
  id: string; project_id: string | null; title: string; notes: string | null; priority: Priority;
  due_day: string | null; due_time: string | null; remind_min: number | null; remind_mins: string | null; recur: string | null;
  done_at: number | null; created_at: number; updated_at: number;
  project_name: string | null; project_color: string | null; subs: number; subs_done: number;
};
export type Subtask = { id: string; task_id: string; title: string; done: number; order_index: number };
export type TaskInput = {
  title: string; notes?: string | null; priority?: Priority; project_id?: string | null;
  due_day?: string | null; due_time?: string | null; remind_min?: number | null; reminds?: number[]; recur?: Recur | null;
};

/** [remind_min, remind_mins] columns for a task input (reminds list, or the legacy single value). */
const remindCols = (i: TaskInput): [number | null, string | null] => {
  const sorted = parseReminds((i.reminds ?? (i.remind_min != null ? [i.remind_min] : [])).join(','), null);
  return sorted.length ? [sorted[sorted.length - 1], sorted.join(',')] : [null, null];
};

export const PROJECT_COLORS = ['#FF5A5F', '#FB923C', '#FACC15', '#C6F432', '#4ADE80', '#4FC3F7', '#A78BFA', '#F472B6'];
export const parseRecur = (r: string | null): Recur | null => (r ? (JSON.parse(r) as Recur) : null);

const SELECT = `SELECT t.*, p.name AS project_name, p.color AS project_color,
  (SELECT COUNT(*) FROM task_subtasks s WHERE s.task_id = t.id) AS subs,
  (SELECT COUNT(*) FROM task_subtasks s WHERE s.task_id = t.id AND s.done = 1) AS subs_done
  FROM task_items t LEFT JOIN task_projects p ON p.id = t.project_id`;

// ---------- projects ----------
export const listProjects = () =>
  db.getAllAsync<Project>(`SELECT p.*, (SELECT COUNT(*) FROM task_items t WHERE t.project_id = p.id AND t.done_at IS NULL) AS open
    FROM task_projects p ORDER BY p.order_index, p.name`);

export async function saveProject(p: { id?: string; name: string; color: string }) {
  const id = p.id ?? uuid(), t = now();
  await db.runAsync(
    `INSERT INTO task_projects (id, name, color, order_index, created_at, updated_at) VALUES (?,?,?,(SELECT COUNT(*) FROM task_projects),?,?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, color = excluded.color, updated_at = excluded.updated_at`,
    id, p.name.trim(), p.color, t, t,
  );
  return id;
}
export const deleteProject = (id: string) => db.runAsync('DELETE FROM task_projects WHERE id = ?', id);

/** Project id for a "#name" typed in quick add; creates it if new. */
export async function ensureProject(name: string) {
  const hit = await db.getFirstAsync<{ id: string }>('SELECT id FROM task_projects WHERE lower(name) = lower(?)', name.trim());
  if (hit) return hit.id;
  const n = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM task_projects'))?.n ?? 0;
  return saveProject({ name, color: PROJECT_COLORS[n % PROJECT_COLORS.length] });
}

// ---------- tasks ----------
export const openTasks = () => db.getAllAsync<Task>(`${SELECT} WHERE t.done_at IS NULL`);
export const projectTasks = (projectId: string | null) =>
  db.getAllAsync<Task>(`${SELECT} WHERE t.done_at IS NULL AND ${projectId ? 't.project_id = ?' : 't.project_id IS NULL'}`, ...(projectId ? [projectId] : []));
export const doneTasks = (limit = 100) => db.getAllAsync<Task>(`${SELECT} WHERE t.done_at IS NOT NULL ORDER BY t.done_at DESC LIMIT ?`, limit);
export const getTask = (id: string) => db.getFirstAsync<Task>(`${SELECT} WHERE t.id = ?`, id);
export const subtasks = (taskId: string) => db.getAllAsync<Subtask>('SELECT * FROM task_subtasks WHERE task_id = ? ORDER BY order_index, created_at', taskId);

export async function addTask(input: TaskInput) {
  const id = uuid(), t = now();
  await db.runAsync(
    `INSERT INTO task_items (id, project_id, title, notes, priority, due_day, due_time, remind_min, remind_mins, recur, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, input.project_id ?? null, input.title.trim(), input.notes ?? null, input.priority ?? 4, input.due_day ?? null,
    input.due_time ?? null, ...remindCols(input), input.recur ? JSON.stringify(input.recur) : null, t, t,
  );
  await rescheduleNotifications();
  return id;
}

export async function updateTask(id: string, patch: TaskInput) {
  await db.runAsync(
    `UPDATE task_items SET title = ?, notes = ?, priority = ?, project_id = ?, due_day = ?, due_time = ?, remind_min = ?, remind_mins = ?, recur = ?, updated_at = ? WHERE id = ?`,
    patch.title.trim(), patch.notes ?? null, patch.priority ?? 4, patch.project_id ?? null, patch.due_day ?? null,
    patch.due_time ?? null, ...remindCols(patch), patch.recur ? JSON.stringify(patch.recur) : null, now(), id,
  );
  await rescheduleNotifications();
}

/**
 * Done. A recurring task leaves a completed copy behind (history) and moves itself to the next occurrence
 * after today, with its checklist reset.
 */
export async function completeTask(id: string) {
  const task = await getTask(id);
  if (!task || task.done_at) return;
  const t = now();
  const rule = parseRecur(task.recur);
  await db.withTransactionAsync(async () => {
    if (!rule) {
      await db.runAsync('UPDATE task_items SET done_at = ?, updated_at = ? WHERE id = ?', t, t, id);
      return;
    }
    await db.runAsync(
      `INSERT INTO task_items (id, project_id, title, notes, priority, due_day, due_time, done_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      uuid(), task.project_id, task.title, task.notes, task.priority, task.due_day, task.due_time, t, t, t,
    );
    await db.runAsync('UPDATE task_items SET due_day = ?, updated_at = ? WHERE id = ?', advanceRecurrence(rule, task.due_day, dayKey()), t, id);
    await db.runAsync('UPDATE task_subtasks SET done = 0, updated_at = ? WHERE task_id = ?', t, id);
  });
  await rescheduleNotifications();
}

export async function uncompleteTask(id: string) {
  await db.runAsync('UPDATE task_items SET done_at = NULL, updated_at = ? WHERE id = ?', now(), id);
  await rescheduleNotifications();
}

export async function deleteTask(id: string) {
  await db.runAsync('DELETE FROM task_items WHERE id = ?', id);
  await rescheduleNotifications();
}

export async function addSubtask(taskId: string, title: string) {
  const t = now();
  await db.runAsync(
    `INSERT INTO task_subtasks (id, task_id, title, order_index, created_at, updated_at)
     VALUES (?,?,?,(SELECT COUNT(*) FROM task_subtasks WHERE task_id = ?),?,?)`,
    uuid(), taskId, title.trim(), taskId, t, t,
  );
}
export const toggleSubtask = (s: Subtask) => db.runAsync('UPDATE task_subtasks SET done = ?, updated_at = ? WHERE id = ?', s.done ? 0 : 1, now(), s.id);
export const deleteSubtask = (id: string) => db.runAsync('DELETE FROM task_subtasks WHERE id = ?', id);

// ---------- reminders ----------
/**
 * Reminders for open tasks firing in the next `days` days (future times only), including the upcoming
 * occurrences of recurring tasks. Scheduled centrally by rescheduleNotifications() via moduleReminders.
 */
export async function taskReminders(days = 3): Promise<{ when: number; title: string; body: string }[]> {
  const rows = await db.getAllAsync<Pick<Task, 'title' | 'due_day' | 'due_time' | 'remind_min' | 'remind_mins' | 'priority' | 'recur'>>(
    'SELECT title, due_day, due_time, remind_min, remind_mins, priority, recur FROM task_items WHERE done_at IS NULL AND remind_min IS NOT NULL AND due_day IS NOT NULL',
  );
  const t = now(), end = t + days * 86_400_000, lastDay = addDays(dayKey(), days + 1);
  const out: { when: number; title: string; body: string }[] = [];
  for (const r of rows) {
    const rule = parseRecur(r.recur);
    for (let day: string | null = r.due_day; day && day <= lastDay; day = rule ? nextOccurrence(rule, day) : null) {
      for (const min of parseReminds(r.remind_mins, r.remind_min)) {
        const when = reminderAt(day, r.due_time, min);
        if (when != null && when > t && when <= end) {
          const lead = min === 0 ? '' : min < 60 ? ` · in ${min} min` : min < 1440 ? ` · in ${min / 60} h` : ' · tomorrow';
          out.push({ when, title: r.priority <= 2 ? `P${r.priority} task` : 'Task', body: (r.due_time ? `${r.title} · ${r.due_time}` : r.title) + lead });
        }
      }
    }
  }
  return out.sort((a, b) => a.when - b.when);
}
