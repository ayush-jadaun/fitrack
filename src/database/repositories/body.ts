import { Directory, File, Paths } from 'expo-file-system';
import { db, now, uuid } from '../db';

export const TAPE = ['waist', 'chest', 'shoulders', 'neck', 'left_arm', 'right_arm', 'left_thigh', 'right_thigh', 'hips'] as const;
export const labelOf = (type: string) =>
  type.startsWith('custom:') ? type.slice(7)
    : ({ weight: 'Weight', body_fat: 'Body fat', resting_hr: 'Resting HR', sleep_h: 'Sleep' } as Record<string, string>)[type]
      ?? type.replace('_', ' ').replace(/^\w/, (c) => c.toUpperCase());
export const unitOf = (type: string) =>
  ({ weight: 'kg', body_fat: '%', resting_hr: 'bpm', sleep_h: 'h' } as Record<string, string>)[type] ?? 'cm';

export type Measurement = { id: string; type: string; value: number; unit: string; source: string; notes: string | null; recorded_at: number };

export const addMeasurement = (type: string, value: number, opts: { source?: 'manual' | 'device' | 'estimated'; notes?: string; at?: number } = {}) =>
  db.runAsync(
    'INSERT INTO body_measurements (id, type, value, unit, source, notes, recorded_at) VALUES (?,?,?,?,?,?,?)',
    uuid(), type, value, unitOf(type), opts.source ?? 'manual', opts.notes ?? null, opts.at ?? now(),
  );

export const latestValue = async (type: string) =>
  (await db.getFirstAsync<{ value: number }>('SELECT value FROM body_measurements WHERE type = ? ORDER BY recorded_at DESC LIMIT 1', type))?.value ?? null;

export const series = (type: string, from = 0) =>
  db.getAllAsync<Measurement>('SELECT * FROM body_measurements WHERE type = ? AND recorded_at >= ? ORDER BY recorded_at', type, from);

export const deleteMeasurement = (id: string) => db.runAsync('DELETE FROM body_measurements WHERE id = ?', id);
/** Undo for deleteMeasurement: the same row back, same id. */
export const restoreMeasurement = (m: Measurement) =>
  db.runAsync('INSERT OR IGNORE INTO body_measurements (id, type, value, unit, source, notes, recorded_at) VALUES (?,?,?,?,?,?,?)',
    m.id, m.type, m.value, m.unit, m.source, m.notes, m.recorded_at);

export const measurementTypes = async () =>
  (await db.getAllAsync<{ type: string }>('SELECT DISTINCT type FROM body_measurements')).map((r) => r.type);

// ---- progress photos: copied into the app's private document dir, never uploaded ----
export type Photo = { id: string; uri: string; pose: 'front' | 'side' | 'back'; recorded_at: number };
export const photoDir = () => new Directory(Paths.document, 'photos');

export async function addPhoto(pose: Photo['pose'], sourceUri: string) {
  const dir = photoDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const id = uuid();
  const dest = new File(dir, `${id}.jpg`);
  await new File(sourceUri).copy(dest);
  await db.runAsync('INSERT INTO progress_photos (id, uri, pose, recorded_at) VALUES (?,?,?,?)', id, `${id}.jpg`, pose, now());
}

/** Stored uri is a filename relative to the photo dir, so restores across reinstalls still resolve. */
export const photoUri = (p: Photo) => new File(photoDir(), p.uri).uri;
export const listPhotos = () => db.getAllAsync<Photo>('SELECT * FROM progress_photos ORDER BY recorded_at DESC');
export async function deletePhoto(p: Photo) {
  const f = new File(photoDir(), p.uri);
  if (f.exists) f.delete();
  await db.runAsync('DELETE FROM progress_photos WHERE id = ?', p.id);
}
