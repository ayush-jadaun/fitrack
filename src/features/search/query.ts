// Global search: pure SQL builders + ranking (no RN imports; node tests run the SQL against the real schema).
// One cheap query per type: LIKE over a few columns, ranked in SQL, `COUNT(*) OVER ()` gives the group total
// in the same round trip, LIMIT/OFFSET pages through it.

export type Kind = 'task' | 'note' | 'money' | 'doc' | 'habit' | 'workout' | 'exercise' | 'food' | 'subject';

/** Display order of the groups. */
export const KINDS: Kind[] = ['task', 'note', 'money', 'doc', 'habit', 'workout', 'exercise', 'food', 'subject'];

export const LABEL: Record<Kind, string> = {
  task: 'Tasks', note: 'Notes', money: 'Money', doc: 'Documents', habit: 'Habits', workout: 'Workouts', exercise: 'Exercises', food: 'Foods logged', subject: 'Attendance',
};

/** Every query returns these columns: id, title, meta (secondary text), day, amount (paise, money only), total. */
export type Row = { id: string; title: string; meta: string | null; day: string | null; amount: number | null; total: number };

type Spec = {
  /** FROM … [JOIN …] plus any fixed filter. Must expose the select columns below. */
  from: string; where?: string;
  select: string; // id, title, meta, day, amount
  cols: string[]; // searched columns
  title: string; // column ranked against the query
  order: string; // tie-break after rank
  group?: string;
};

const SPECS: Record<Kind, Spec> = {
  task: {
    from: 'task_items t', cols: ['t.title', 't.notes'], title: 't.title',
    select: "t.id, t.title, CASE WHEN t.done_at IS NOT NULL THEN 'Done' ELSE t.due_day END AS meta, t.due_day AS day, NULL AS amount",
    order: '(t.done_at IS NOT NULL), t.updated_at DESC',
  },
  note: {
    from: 'task_notes n', cols: ['n.title', 'n.body'], title: "COALESCE(NULLIF(n.title, ''), n.body)",
    // untitled notes show their first line
    select: "n.id, COALESCE(NULLIF(trim(n.title), ''), NULLIF(trim(substr(n.body, 1, instr(n.body || char(10), char(10)) - 1)), ''), 'Untitled') AS title, "
      + "CASE WHEN n.kind = 'summary' THEN 'Summary' END AS meta, date(n.updated_at / 1000, 'unixepoch', 'localtime') AS day, NULL AS amount",
    order: 'n.pinned DESC, n.updated_at DESC',
  },
  money: {
    from: 'money_txns t LEFT JOIN money_categories c ON c.id = t.category_id', cols: ['t.merchant', 't.note', 'c.name'],
    title: "COALESCE(t.merchant, t.note, c.name, '')",
    select: "t.id, COALESCE(NULLIF(t.merchant, ''), NULLIF(t.note, ''), c.name, t.kind) AS title, c.name AS meta, t.day, t.amount_paise AS amount",
    order: 't.at DESC',
  },
  doc: { from: 'docs d', cols: ['d.title'], title: 'd.title', select: 'd.id, d.title, d.kind AS meta, NULL AS day, NULL AS amount', order: 'd.pinned DESC, d.created_at DESC' },
  habit: {
    from: 'habit_habits h', cols: ['h.name', 'h.unit'], title: 'h.name',
    select: "h.id, h.name AS title, CASE WHEN h.archived THEN 'Archived' ELSE NULL END AS meta, NULL AS day, NULL AS amount", order: 'h.archived, h.sort',
  },
  workout: {
    from: 'workouts w', where: "w.status = 'completed'", cols: ['w.name', 'w.notes'], title: 'w.name',
    select: "w.id, w.name AS title, NULL AS meta, date(w.start_time / 1000, 'unixepoch', 'localtime') AS day, NULL AS amount", order: 'w.start_time DESC',
  },
  exercise: {
    from: 'exercises e', cols: ['e.name', 'e.primary_muscles'], title: 'e.name',
    select: 'e.id, e.name AS title, e.primary_muscles AS meta, NULL AS day, NULL AS amount', order: 'e.name',
  },
  food: {
    from: 'food_logs l JOIN foods f ON f.id = l.food_id', cols: ['f.name'], title: 'f.name', group: 'f.id',
    select: "f.id, f.name AS title, COUNT(*) || '×' AS meta, MAX(l.day) AS day, NULL AS amount", order: 'MAX(l.day) DESC',
  },
  subject: {
    from: 'att_subjects s', where: 's.archived = 0', cols: ['s.name'], title: 's.name',
    select: 's.id, s.name AS title, s.kind AS meta, NULL AS day, NULL AS amount', order: 's.name',
  },
};

/** Escape LIKE wildcards so "50%" or "a_b" match literally (paired with ESCAPE '\'). */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

/** Lowercased words of the query; empty when there's nothing worth searching. */
export const terms = (q: string) => q.trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);

/** "250" / "₹1,299.50" → paise, for matching transactions by amount. */
export function amountOf(q: string): number | null {
  const s = q.trim().replace(/^₹\s*/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/**
 * SQL + params for one group. Every word must appear in some searched column (AND of ORs).
 * Rank: exact title 0, title prefix 1, word-start in title 2, anywhere 3; then the group's own order.
 */
export function buildQuery(kind: Kind, q: string, limit: number, offset = 0): { sql: string; params: (string | number)[] } | null {
  const words = terms(q);
  if (!words.length) return null;
  const sp = SPECS[kind];
  const params: (string | number)[] = [];
  const phrase = escapeLike(words.join(' '));
  const match = words.map((w) => {
    const like = `%${escapeLike(w)}%`;
    params.push(...sp.cols.map(() => like));
    return `(${sp.cols.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`;
  });
  let where = match.join(' AND ');
  const paise = kind === 'money' ? amountOf(q) : null;
  if (paise != null) { where = `(${where} OR t.amount_paise = ?)`; params.push(paise); }
  if (sp.where) where = `${sp.where} AND ${where}`;
  const rank = `CASE WHEN ${sp.title} LIKE ? ESCAPE '\\' THEN 0 WHEN ${sp.title} LIKE ? ESCAPE '\\' THEN 1 WHEN ${sp.title} LIKE ? ESCAPE '\\' THEN 2 ELSE 3 END`;
  const sql = `SELECT ${sp.select}, COUNT(*) OVER () AS total FROM ${sp.from} WHERE ${where}`
    + (sp.group ? ` GROUP BY ${sp.group}` : '')
    + ` ORDER BY ${rank}, ${sp.order} LIMIT ? OFFSET ?`;
  params.push(phrase, `${phrase}%`, `% ${phrase}%`, limit, offset);
  return { sql, params };
}

/** Where a result opens. */
export function hrefFor(kind: Kind, id: string): string {
  const e = encodeURIComponent(id);
  switch (kind) {
    case 'task': return `/tasks/${e}`;
    case 'note': return `/tasks/note/${e}`;
    case 'money': return `/money/add?id=${e}`;
    case 'doc': return `/docs/${e}`;
    case 'habit': return `/habits/${e}`;
    case 'workout': return `/workout/${e}`;
    case 'exercise': return `/workout/exercise?id=${e}`;
    case 'food': return '/nutrition';
    case 'subject': return `/attendance/subject?id=${e}`;
  }
}

/** Most-recent-first list of past searches, deduped case-insensitively, capped. */
export function pushRecent(list: string[], q: string, max = 8): string[] {
  const t = q.trim();
  if (!t) return list;
  return [t, ...list.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, max);
}
