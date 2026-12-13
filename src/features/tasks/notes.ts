// Notes + task-close summaries: pure helpers (no RN imports; node tests run them and the list SQL on real SQLite).

export type NoteKind = 'note' | 'summary';
export type NoteFilter = 'all' | NoteKind;

/** Mood on a summary: 3 went well, 2 okay, 1 tough. */
export const MOODS = [
  { mood: 3, emoji: '😀', label: 'Went well' },
  { mood: 2, emoji: '😐', label: 'Okay' },
  { mood: 1, emoji: '😣', label: 'Tough' },
] as const;
export const moodEmoji = (m: number | null) => MOODS.find((x) => x.mood === m)?.emoji ?? '';

const CHECK = /^(\s*)- \[( |x|X)\] /;
const firstLine = (body: string) => body.split('\n').find((l) => l.trim())?.trim() ?? '';
const plain = (line: string) => line.replace(CHECK, '').replace(/^#+\s*/, '').trim();

/** Nothing worth saving (a new note is only created once this is false). */
export const isBlank = (title: string, body: string) => !title.trim() && !body.trim();

/** The title, or the body's first non-empty line when the title is empty. */
export const noteTitle = (n: { title: string; body: string }) => n.title.trim() || plain(firstLine(n.body)) || 'Untitled';

/** One-line preview of the body (minus the line already used as the title), checkboxes as ☐/☑. */
export function excerpt(n: { title: string; body: string }, max = 160) {
  let lines = n.body.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!n.title.trim()) lines = lines.slice(1);
  const s = lines.map((l) => l.replace(CHECK, (_m, _i, x: string) => (x === ' ' ? '☐ ' : '☑ '))).join(' · ');
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

export type Check = { line: number; done: boolean; text: string };
/** Body lines written as "- [ ] …" / "- [x] …". */
export const parseChecks = (body: string): Check[] => body.split('\n').flatMap((l, line) => {
  const m = CHECK.exec(l);
  return m ? [{ line, done: m[2] !== ' ', text: l.slice(m[0].length) }] : [];
});
/** Flip the checkbox on one body line; other lines untouched. */
export const toggleCheck = (body: string, line: number) => body.split('\n')
  .map((l, i) => (i === line ? l.replace(CHECK, (_m, ind: string, x: string) => `${ind}- [${x === ' ' ? 'x' : ' '}] `) : l)).join('\n');

/** Body lines that can become a task (non-empty, checkbox/heading markers stripped). */
export const taskLines = (body: string) => body.split('\n').map(plain).filter(Boolean);

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", else "12 Mar". */
export function editedAgo(at: number, now = Date.now()) {
  const m = Math.floor((now - at) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / (24 * 60));
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

const esc = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);
export const NOTE_SELECT = `SELECT n.*, p.name AS project_name, p.color AS project_color FROM task_notes n LEFT JOIN task_projects p ON p.id = n.project_id`;

/** One page of the Notes list: pinned first, then last edited. Every search word must be in the title or body. */
export function notesQuery(o: { q?: string; kind?: NoteFilter; limit: number; offset?: number }) {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (o.kind && o.kind !== 'all') { where.push('n.kind = ?'); params.push(o.kind); }
  for (const w of (o.q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) {
    where.push("(n.title LIKE ? ESCAPE '\\' OR n.body LIKE ? ESCAPE '\\')");
    params.push(`%${esc(w)}%`, `%${esc(w)}%`);
  }
  params.push(o.limit, o.offset ?? 0);
  return {
    sql: `${NOTE_SELECT}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY n.pinned DESC, n.updated_at DESC LIMIT ? OFFSET ?`,
    params,
  };
}
