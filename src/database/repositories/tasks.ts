import { db, dayKey, now, uuid } from '../db';
import { line } from '@/services/copy';
import { addDays, advanceRecurrence, type Drop, nextOccurrence, parseReminds, reminderAt, validTitle, type Priority, type Recur } from '@/features/tasks/logic';
import { rescheduleNotifications } from '@/services/notifications';
import { restore, snapshot } from './undo';

export type Project = { id: string; name: string; color: string; order_index: number; open: number };
export type Task = {
  id: string; project_id: string | null; title: string; notes: string | null; priority: Priority;
  due_day: string | null; due_time: string | null; remind_min: number | null; remind_mins: string | null; recur: string | null;
  done_at: number | null; created_at: number; updated_at: number; stage: string | null;
  project_name: string | null; project_color: string | null; subs: number; subs_done: number;
};
export type Subtask = { id: string; task_id: string; title: string; done: number; order_index: number };
export type TaskInput = {
  title: string; notes?: string | null; priority?: Priority; project_id?: string | null;
  due_day?: string | null; due_time?: string | null; remind_min?: number | null; reminds?: number[]; recur?: Recur | null; stage?: string | null;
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
/** Its tasks move to the Inbox (SET NULL). Resolves to its undo, which moves them back. */
export async function deleteProject(id: string) {
  const [p, tasks] = await Promise.all([snapshot('task_projects', 'id = ?', id), db.getAllAsync<{ id: string }>('SELECT id FROM task_items WHERE project_id = ?', id)]);
  await db.runAsync('DELETE FROM task_projects WHERE id = ?', id);
  return async () => {
    await restore('task_projects', p);
    const t = now();
    for (const x of tasks) await db.runAsync('UPDATE task_items SET project_id = ?, updated_at = ? WHERE id = ?', id, t, x.id);
  };
}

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
  if (!validTitle(input.title)) throw new Error('Task needs a name');
  const id = uuid(), t = now();
  await db.runAsync(
    `INSERT INTO task_items (id, project_id, title, notes, priority, due_day, due_time, remind_min, remind_mins, recur, stage, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id, input.project_id ?? null, input.title.trim(), input.notes ?? null, input.priority ?? 4, input.due_day ?? null,
    input.due_time ?? null, ...remindCols(input), input.recur ? JSON.stringify(input.recur) : null, input.stage ?? null, t, t,
  );
  await rescheduleNotifications();
  return id;
}

export async function updateTask(id: string, patch: TaskInput) {
  if (!validTitle(patch.title)) throw new Error('Task needs a name');
  await db.runAsync(
    `UPDATE task_items SET title = ?, notes = ?, priority = ?, project_id = ?, due_day = ?, due_time = ?, remind_min = ?, remind_mins = ?, recur = ?, updated_at = ? WHERE id = ?`,
    patch.title.trim(), patch.notes ?? null, patch.priority ?? 4, patch.project_id ?? null, patch.due_day ?? null,
    patch.due_time ?? null, ...remindCols(patch), patch.recur ? JSON.stringify(patch.recur) : null, now(), id,
  );
  await rescheduleNotifications();
}

/**
 * Done. A recurring task leaves a completed copy behind (history) and moves itself to the next occurrence
 * after today, with its checklist reset. Resolves to its undo (a no-op when there was nothing to complete).
 */
export async function completeTask(id: string): Promise<() => Promise<void>> {
  const task = await getTask(id);
  if (!task || task.done_at) return async () => {};
  const t = now();
  const rule = parseRecur(task.recur);
  if (!rule) {
    await db.runAsync('UPDATE task_items SET done_at = ?, updated_at = ? WHERE id = ?', t, t, id);
    await rescheduleNotifications();
    return () => uncompleteTask(id);
  }
  const copy = uuid();
  const subs = await db.getAllAsync<{ id: string; done: number }>('SELECT id, done FROM task_subtasks WHERE task_id = ? AND done = 1', id);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO task_items (id, project_id, title, notes, priority, due_day, due_time, done_at, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      copy, task.project_id, task.title, task.notes, task.priority, task.due_day, task.due_time, t, t, t,
    );
    await db.runAsync('UPDATE task_items SET due_day = ?, stage = NULL, updated_at = ? WHERE id = ?', advanceRecurrence(rule, task.due_day, dayKey()), t, id);
    await db.runAsync('UPDATE task_subtasks SET done = 0, updated_at = ? WHERE task_id = ?', t, id);
  });
  await rescheduleNotifications();
  return async () => {
    const u = now();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM task_items WHERE id = ?', copy);
      await db.runAsync('UPDATE task_items SET due_day = ?, stage = ?, updated_at = ? WHERE id = ?', task.due_day, task.stage ?? null, u, id);
      for (const s of subs) await db.runAsync('UPDATE task_subtasks SET done = 1, updated_at = ? WHERE id = ?', u, s.id);
    });
    await rescheduleNotifications();
  };
}

export async function uncompleteTask(id: string) {
  await db.runAsync('UPDATE task_items SET done_at = NULL, updated_at = ? WHERE id = ?', now(), id);
  await rescheduleNotifications();
}

/** Resolves to its undo (task and checklist come back, and its notes/summaries are linked again). */
export async function deleteTask(id: string) {
  const [task, subs, notes] = await Promise.all([
    snapshot('task_items', 'id = ?', id), snapshot('task_subtasks', 'task_id = ?', id),
    db.getAllAsync<{ id: string }>('SELECT id FROM task_notes WHERE task_id = ?', id),
  ]);
  await db.runAsync('DELETE FROM task_items WHERE id = ?', id);
  await rescheduleNotifications();
  return async () => {
    await restore('task_items', task); await restore('task_subtasks', subs);
    for (const n of notes) await db.runAsync('UPDATE task_notes SET task_id = ? WHERE id = ?', id, n.id);
    await rescheduleNotifications();
  };
}

export async function addSubtask(taskId: string, title: string) {
  if (!validTitle(title)) return;
  const t = now();
  await db.runAsync(
    `INSERT INTO task_subtasks (id, task_id, title, order_index, created_at, updated_at)
     VALUES (?,?,?,(SELECT COUNT(*) FROM task_subtasks WHERE task_id = ?),?,?)`,
    uuid(), taskId, title.trim(), taskId, t, t,
  );
}
export async function renameSubtask(id: string, title: string) {
  if (!validTitle(title)) return;
  await db.runAsync('UPDATE task_subtasks SET title = ?, updated_at = ? WHERE id = ?', title.trim(), now(), id);
}
export const toggleSubtask = (s: Subtask) => db.runAsync('UPDATE task_subtasks SET done = ?, updated_at = ? WHERE id = ?', s.done ? 0 : 1, now(), s.id);
/** Resolves to its undo. */
export async function deleteSubtask(id: string) {
  const rows = await snapshot('task_subtasks', 'id = ?', id);
  await db.runAsync('DELETE FROM task_subtasks WHERE id = ?', id);
  return () => restore('task_subtasks', rows);
}
/** Move a task to another day (row action "Tomorrow"). Resolves to its undo. */
export async function moveTask(id: string, day: string) {
  const old = await db.getFirstAsync<{ due_day: string | null }>('SELECT due_day FROM task_items WHERE id = ?', id);
  const set = async (d: string | null) => { await db.runAsync('UPDATE task_items SET due_day = ?, updated_at = ? WHERE id = ?', d, now(), id); await rescheduleNotifications(); };
  await set(day);
  return () => set(old?.due_day ?? null);
}

// ---------- reminders ----------
/**
 * Reminders for open tasks firing in the next `days` days (future times only), including the upcoming
 * occurrences of recurring tasks. Scheduled centrally by rescheduleNotifications() via moduleReminders.
 */
export async function taskReminders(days = 3): Promise<{ when: number; title: string; body: string; url: string }[]> {
  const rows = await db.getAllAsync<Pick<Task, 'id' | 'title' | 'due_day' | 'due_time' | 'remind_min' | 'remind_mins' | 'priority' | 'recur'>>(
    'SELECT id, title, due_day, due_time, remind_min, remind_mins, priority, recur FROM task_items WHERE done_at IS NULL AND remind_min IS NOT NULL AND due_day IS NOT NULL',
  );
  const t = now(), end = t + days * 86_400_000, lastDay = addDays(dayKey(), days + 1);
  const out: { when: number; title: string; body: string; url: string }[] = [];
  for (const r of rows) {
    const rule = parseRecur(r.recur);
    for (let day: string | null = r.due_day; day && day <= lastDay; day = rule ? nextOccurrence(rule, day) : null) {
      for (const min of parseReminds(r.remind_mins, r.remind_min)) {
        const when = reminderAt(day, r.due_time, min);
        if (when != null && when > t && when <= end) {
          const lead = min === 0 ? (r.due_time ? `Due now (${r.due_time}). ` : '') : min < 60 ? `Due in ${min} min. ` : min < 1440 ? `Due in ${min / 60} h. ` : 'Due tomorrow. ';
          const m = line(r.priority <= 2 ? 'taskUrgent' : 'task', { title: r.title, p: r.priority, when: lead });
          out.push({ when, ...m, url: `/tasks/${r.id}` });
        }
      }
    }
  }
  return out.sort((a, b) => a.when - b.when);
}

// ---------- board ----------
/** Open tasks plus ones done in the last 7 days (the board's Done column), optionally for one list ('inbox' = no list). */
export async function boardTasks(projectId?: string | null) {
  const where = projectId === undefined ? '' : projectId ? ' AND t.project_id = ?' : ' AND t.project_id IS NULL';
  const args = projectId ? [projectId] : [];
  const [open, done] = await Promise.all([
    db.getAllAsync<Task>(`${SELECT} WHERE t.done_at IS NULL${where}`, ...args),
    // Done column clears itself: only the last 7 days (full history stays in the list view's Completed)
    db.getAllAsync<Task>(`${SELECT} WHERE t.done_at >= ?${where} ORDER BY t.done_at DESC LIMIT 30`, now() - 7 * 86_400_000, ...args),
  ]);
  return [...open, ...done];
}

/** Apply a board move (see dropInto). Resolves to its undo. */
export async function applyDrop(task: Task, drop: Exclude<Drop, null>): Promise<() => Promise<void>> {
  if ('complete' in drop) return completeTask(task.id);
  const before = { stage: task.stage, priority: task.priority, due_day: task.due_day, project_id: task.project_id };
  const write = async (v: Partial<typeof before>, doneAt: number | null) => {
    const keys = Object.keys(v) as (keyof typeof before)[];
    await db.runAsync(
      `UPDATE task_items SET ${keys.map((k) => `${k} = ?`).join(', ')}${drop.reopen ? ', done_at = ?' : ''}, updated_at = ? WHERE id = ?`,
      ...keys.map((k) => v[k] ?? null), ...(drop.reopen ? [doneAt] : []), now(), task.id,
    );
    await rescheduleNotifications();
  };
  await write(drop.set, null);
  return () => write(Object.fromEntries(Object.keys(drop.set).map((k) => [k, before[k as keyof typeof before]])), task.done_at ?? null);
}

// layout prefs (local, not synced): settings rows 'tasks.layout.<view>' = 'list' | 'board', 'tasks.group.<view>' = GroupBy
export const getTaskPref = async (key: string) =>
  (await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', `tasks.${key}`))?.value ?? null;
export const setTaskPref = (key: string, value: string) =>
  db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', `tasks.${key}`, value);
