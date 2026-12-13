import { Directory, File, Paths } from 'expo-file-system';
import { db, now, uuid } from '../db';

// Documents (academic calendar, timetables, receipts…): files copied into the app's private folder.
// Local to this phone, not synced (files can be large).
export type Doc = { id: string; title: string; file: string; kind: 'image' | 'pdf' | 'file'; pinned: number; created_at: number };

const docDir = () => new Directory(Paths.document, 'docs');
/** Stored path is a filename relative to the docs folder, so restores across reinstalls still resolve. */
export const docUri = (d: Doc) => new File(docDir(), d.file).uri;

export const listDocs = () => db.getAllAsync<Doc>('SELECT * FROM docs ORDER BY pinned DESC, created_at DESC');
export const getDoc = (id: string) => db.getFirstAsync<Doc>('SELECT * FROM docs WHERE id = ?', id);

export function kindOf(name: string, mime?: string | null): Doc['kind'] {
  if (mime?.startsWith('image/') || /\.(jpe?g|png|heic|webp|gif)$/i.test(name)) return 'image';
  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  return 'file';
}

export async function addDoc(title: string, sourceUri: string, name: string, mime?: string | null) {
  const dir = docDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const id = uuid();
  const ext = name.match(/\.[a-z0-9]{1,5}$/i)?.[0]?.toLowerCase() ?? (mime?.startsWith('image/') ? '.jpg' : '');
  const file = `${id}${ext}`;
  await new File(sourceUri).copy(new File(dir, file));
  await db.runAsync('INSERT INTO docs (id, title, file, kind, pinned, created_at) VALUES (?,?,?,?,0,?)', id, title.trim() || name, file, kindOf(name, mime), now());
  return id;
}

export const renameDoc = (id: string, title: string) => db.runAsync('UPDATE docs SET title = ? WHERE id = ?', title.trim(), id);
export const togglePin = (d: Doc) => db.runAsync('UPDATE docs SET pinned = ? WHERE id = ?', d.pinned ? 0 : 1, d.id);

export async function deleteDoc(d: Doc) {
  const f = new File(docDir(), d.file);
  if (f.exists) f.delete();
  await db.runAsync('DELETE FROM docs WHERE id = ?', d.id);
}

/**
 * Delete with undo: the row goes now, the file a few seconds later unless `undo` runs first.
 * (If the app dies in between, the file is just left behind in the docs folder.)
 */
export async function deleteDocUndoable(d: Doc, graceMs = 6000) {
  await db.runAsync('DELETE FROM docs WHERE id = ?', d.id);
  let undone = false;
  setTimeout(() => {
    if (undone) return;
    const f = new File(docDir(), d.file);
    if (f.exists) f.delete();
  }, graceMs);
  return async () => {
    undone = true;
    await db.runAsync('INSERT OR IGNORE INTO docs (id, title, file, kind, pinned, created_at) VALUES (?,?,?,?,?,?)', d.id, d.title, d.file, d.kind, d.pinned, d.created_at);
  };
}
