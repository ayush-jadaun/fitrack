import { db, now, uuid } from '../db';
import { NOTE_SELECT, notesQuery, type NoteFilter, type NoteKind } from '@/features/tasks/notes';
import { restore, snapshot } from './undo';

export type Note = {
  id: string; title: string; body: string; pinned: number; project_id: string | null; task_id: string | null;
  kind: NoteKind; mood: number | null; created_at: number; updated_at: number;
  project_name: string | null; project_color: string | null;
};
export type NoteInput = { title?: string; body?: string; project_id?: string | null; task_id?: string | null; kind?: NoteKind; mood?: number | null };

/** Pinned first, then last edited; `q` searches title and body. Paged. */
export function listNotes(o: { q?: string; kind?: NoteFilter; limit: number; offset?: number }) {
  const b = notesQuery(o);
  return db.getAllAsync<Note>(b.sql, ...b.params);
}
export const getNote = (id: string) => db.getFirstAsync<Note>(`${NOTE_SELECT} WHERE n.id = ?`, id);
/** A task's close summaries, newest first. */
export const notesForTask = (taskId: string) =>
  db.getAllAsync<Note>(`${NOTE_SELECT} WHERE n.task_id = ? ORDER BY n.created_at DESC`, taskId);

export async function createNote(i: NoteInput) {
  const id = uuid(), t = now();
  await db.runAsync(
    `INSERT INTO task_notes (id, title, body, project_id, task_id, kind, mood, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    id, i.title ?? '', i.body ?? '', i.project_id ?? null, i.task_id ?? null, i.kind ?? 'note', i.mood ?? null, t, t,
  );
  return id;
}

/** Autosave: writes only the given fields. */
export async function updateNote(id: string, patch: Pick<NoteInput, 'title' | 'body' | 'project_id' | 'mood'>) {
  const keys = (['title', 'body', 'project_id', 'mood'] as const).filter((k) => patch[k] !== undefined);
  if (!keys.length) return;
  await db.runAsync(`UPDATE task_notes SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...keys.map((k) => patch[k] ?? null), now(), id);
}

/** Pinning doesn't count as an edit (keeps its place among the unpinned by last edit). */
export const togglePin = (id: string) => db.runAsync('UPDATE task_notes SET pinned = 1 - pinned WHERE id = ?', id);

/** Resolves to its undo. */
export async function deleteNote(id: string) {
  const rows = await snapshot('task_notes', 'id = ?', id);
  await db.runAsync('DELETE FROM task_notes WHERE id = ?', id);
  return () => restore('task_notes', rows);
}
