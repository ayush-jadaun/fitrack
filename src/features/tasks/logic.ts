// Tasks: pure helpers (no RN imports) — sorting, grouping, recurrence, quick-add parsing. Node-tested.
// Days are local calendar days 'YYYY-MM-DD'; times 'HH:MM'.

export type Priority = 1 | 2 | 3 | 4;
export type Recur =
  | { freq: 'daily'; every?: number }
  | { freq: 'weekdays' }
  | { freq: 'weekly'; every?: number; days: number[] } // 0 = Sunday
  | { freq: 'monthly'; every?: number; day: number } // day of month (clamped to month length)
  | { freq: 'yearly' };

export type TaskLite = { priority: number; due_day: string | null; due_time: string | null; done_at: number | null; created_at: number };

const pad = (n: number) => `${n}`.padStart(2, '0');
export const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (day: string, n: number) => {
  const d = fromDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
};
const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const monthDay = (y: number, m: number, day: number) => toDay(new Date(y, m, Math.min(day, daysInMonth(y, m))));

/** Sort: priority (P1 first), then due day (none last), then time (none last), then oldest first. */
export function compareTasks(a: TaskLite, b: TaskLite) {
  if (a.priority !== b.priority) return a.priority - b.priority;
  const ad = a.due_day ?? '9999', bd = b.due_day ?? '9999';
  if (ad !== bd) return ad < bd ? -1 : 1;
  const at = a.due_time ?? '99', bt = b.due_time ?? '99';
  if (at !== bt) return at < bt ? -1 : 1;
  return a.created_at - b.created_at;
}

/** Open tasks due today or earlier, split into overdue / today, each sorted. */
export function groupToday<T extends TaskLite>(tasks: T[], today: string) {
  const open = tasks.filter((t) => !t.done_at && t.due_day && t.due_day <= today).sort(compareTasks);
  return { overdue: open.filter((t) => t.due_day! < today), today: open.filter((t) => t.due_day === today) };
}

/** Open tasks due in the next `days` days after today, grouped by day (ascending). */
export function groupUpcoming<T extends TaskLite>(tasks: T[], today: string, days = 7) {
  const end = addDays(today, days);
  const out: { day: string; tasks: T[] }[] = [];
  for (let i = 1; i <= days; i++) out.push({ day: addDays(today, i), tasks: [] });
  for (const t of tasks) {
    if (t.done_at || !t.due_day || t.due_day <= today || t.due_day > end) continue;
    out.find((g) => g.day === t.due_day)?.tasks.push(t);
  }
  out.forEach((g) => g.tasks.sort(compareTasks));
  return out;
}

/** The next occurrence strictly after `from`. */
export function nextOccurrence(r: Recur, from: string): string {
  const d = fromDay(from);
  switch (r.freq) {
    case 'daily':
      return addDays(from, r.every ?? 1);
    case 'weekdays': {
      let x = addDays(from, 1);
      while ([0, 6].includes(fromDay(x).getDay())) x = addDays(x, 1);
      return x;
    }
    case 'weekly': {
      const days = r.days.length ? [...r.days].sort() : [d.getDay()];
      const every = r.every ?? 1;
      // later this week first
      for (let i = 1; i <= 6 - d.getDay(); i++) if (days.includes(d.getDay() + i)) return addDays(from, i);
      // else first chosen day in the week `every` weeks on (weeks start Sunday)
      const weekStart = addDays(from, -d.getDay() + 7 * every);
      return addDays(weekStart, days[0]);
    }
    case 'monthly': {
      const every = r.every ?? 1;
      const sameMonth = monthDay(d.getFullYear(), d.getMonth(), r.day);
      if (every === 1 && sameMonth > from) return sameMonth;
      return monthDay(d.getFullYear(), d.getMonth() + every, r.day);
    }
    case 'yearly':
      return monthDay(d.getFullYear() + 1, d.getMonth(), d.getDate());
  }
}

/** First occurrence on or after `today` (used when a rule is set without a date). */
export function firstOccurrence(r: Recur, today: string): string {
  const d = fromDay(today);
  if (r.freq === 'daily' || r.freq === 'yearly') return today;
  if (r.freq === 'weekdays') return [0, 6].includes(d.getDay()) ? nextOccurrence(r, today) : today;
  if (r.freq === 'weekly') return r.days.includes(d.getDay()) || !r.days.length ? today : nextOccurrence({ ...r, every: 1 }, today);
  const m = monthDay(d.getFullYear(), d.getMonth(), r.day);
  return m >= today ? m : monthDay(d.getFullYear(), d.getMonth() + 1, r.day);
}

/** Completing a recurring task moves it to the next occurrence after today (missed ones are skipped). */
export function advanceRecurrence(r: Recur, due: string | null, today: string) {
  let next = nextOccurrence(r, due ?? today);
  while (next <= today) next = nextOccurrence(r, next);
  return next;
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ord = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

export function recurLabel(r: Recur | null) {
  if (!r) return '';
  switch (r.freq) {
    case 'daily': return (r.every ?? 1) > 1 ? `Every ${r.every} days` : 'Every day';
    case 'weekdays': return 'Every weekday';
    case 'weekly': return `${(r.every ?? 1) > 1 ? `Every ${r.every} weeks` : 'Every week'}${r.days.length ? ` on ${r.days.map((x) => DOW[x]).join(', ')}` : ''}`;
    case 'monthly': return `${(r.every ?? 1) > 1 ? `Every ${r.every} months` : 'Every month'} on the ${ord(r.day)}`;
    case 'yearly': return 'Every year';
  }
}

/** "Today", "Tomorrow", "Yesterday", "Fri", "12 Dec" (+ time). */
export function dueLabel(day: string | null, time: string | null, today: string) {
  if (!day) return '';
  const diff = Math.round((fromDay(day).getTime() - fromDay(today).getTime()) / 86_400_000);
  const base = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday'
    : diff > 1 && diff < 7 ? DOW[fromDay(day).getDay()]
    : fromDay(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return time ? `${base} ${time}` : base;
}

/** All reminder offsets (minutes before) of a task, largest first. remind_mins "60,10" wins over the legacy single remind_min. */
export function parseReminds(remindMins: string | null | undefined, remindMin: number | null | undefined): number[] {
  const list = remindMins ? remindMins.split(',').map(Number).filter((n) => Number.isFinite(n) && n >= 0) : remindMin != null ? [remindMin] : [];
  return [...new Set(list)].sort((a, b) => b - a);
}

/** When a reminder fires (ms), or null. Date-only tasks remind relative to 09:00 that day. */
export function reminderAt(day: string | null, time: string | null, remindMin: number | null) {
  if (!day || remindMin == null) return null;
  const [h, m] = (time ?? '09:00').split(':').map(Number);
  const d = fromDay(day);
  d.setHours(h, m, 0, 0);
  return d.getTime() - remindMin * 60_000;
}

// ---------- quick add: "Pay rent tomorrow 9am p1 #Home every month" ----------

export type Parsed = { title: string; priority?: Priority; due_day?: string; due_time?: string; project?: string; recur?: Recur; chips: string[] };

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const wd = (s: string) => WEEKDAYS.findIndex((w) => w.startsWith(s) && s.length >= 3);
const WD = '(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|urday|sday)?';
const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';

export function parseQuickAdd(input: string, now: Date): Parsed {
  let s = ` ${input.trim()} `;
  const today = toDay(now);
  const out: Parsed = { title: '', chips: [] };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = s.match(re);
    if (m) { fn(m); s = s.replace(m[0], ' '); }
  };

  take(/\s[pP]([1-4])(?=\s)/, (m) => { out.priority = Number(m[1]) as Priority; });
  take(/\s#([\p{L}\p{N}_-]+)(?=\s)/u, (m) => { out.project = m[1]; });

  // recurrence
  take(new RegExp(`\\s(?:every|each)\\s+(\\d+)\\s+(day|week|month)s?(?=\\s)`, 'i'), (m) => {
    const n = Number(m[1]), u = m[2].toLowerCase();
    out.recur = u === 'day' ? { freq: 'daily', every: n } : u === 'week' ? { freq: 'weekly', every: n, days: [] } : { freq: 'monthly', every: n, day: 0 };
  });
  if (!out.recur) take(new RegExp(`\\s(?:every|each)\\s+(${WD}(?:\\s*(?:,|and|&)\\s*${WD})*)(?=\\s)`, 'i'), (m) => {
    const days = [...m[1].toLowerCase().matchAll(new RegExp(WD, 'g'))].map((x) => wd(x[1]));
    out.recur = { freq: 'weekly', days: [...new Set(days)].sort() };
  });
  if (!out.recur) take(/\s(every\s+day|daily|every\s+weekday|weekdays|every\s+week|weekly|every\s+month|monthly|every\s+year|yearly)(?=\s)/i, (m) => {
    const k = m[1].toLowerCase().replace(/\s+/g, ' ');
    out.recur = k === 'every day' || k === 'daily' ? { freq: 'daily' }
      : k === 'every weekday' || k === 'weekdays' ? { freq: 'weekdays' }
      : k === 'every week' || k === 'weekly' ? { freq: 'weekly', days: [] }
      : k === 'every month' || k === 'monthly' ? { freq: 'monthly', day: 0 } : { freq: 'yearly' };
  });

  // time
  take(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s)/i, (m) => {
    let h = Number(m[1]) % 12;
    if (m[3].toLowerCase() === 'pm') h += 12;
    out.due_time = `${pad(h)}:${pad(Number(m[2] ?? 0))}`;
  });
  if (!out.due_time) take(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/, (m) => { out.due_time = `${pad(Number(m[1]))}:${m[2]}`; });
  if (!out.due_time) take(/\s(?:at\s+)?(noon|midnight)(?=\s)/i, (m) => { out.due_time = m[1].toLowerCase() === 'noon' ? '12:00' : '00:00'; });

  // date
  // no "tom" / "tod": they're names ("Call Tom") far more often than abbreviations
  take(/\s(today|tonight)(?=\s)/i, () => { out.due_day = today; });
  if (!out.due_day) take(/\s(tomorrow|tmrw|tmr)(?=\s)/i, () => { out.due_day = addDays(today, 1); });
  if (!out.due_day) take(/\sin\s+(\d+)\s+(day|week|month)s?(?=\s)/i, (m) => {
    const n = Number(m[1]), u = m[2].toLowerCase();
    out.due_day = u === 'day' ? addDays(today, n) : u === 'week' ? addDays(today, 7 * n) : monthDay(now.getFullYear(), now.getMonth() + n, now.getDate());
  });
  if (!out.due_day) take(new RegExp(`\\s(next\\s+)?(?:on\\s+)?${WD}(?=\\s)`, 'i'), (m) => {
    // "fri" = the coming Friday (today if it's Friday); "next fri" on a Friday = a week later
    const diff = (wd(m[2].toLowerCase()) - now.getDay() + 7) % 7;
    out.due_day = addDays(today, m[1] && diff === 0 ? 7 : diff);
  });
  if (!out.due_day) take(new RegExp(`\\s(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON}(?=\\s)`, 'i'), (m) => { out.due_day = futureDate(now, MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), Number(m[1])); });
  if (!out.due_day) take(new RegExp(`\\s(?:on\\s+)?${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=\\s)`, 'i'), (m) => { out.due_day = futureDate(now, MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), Number(m[2])); });

  // a recurrence without its own anchor takes it from the date (or today)
  if (out.recur) {
    const anchor = fromDay(out.due_day ?? today);
    if (out.recur.freq === 'weekly' && !out.recur.days.length) out.recur.days = [anchor.getDay()];
    if (out.recur.freq === 'monthly' && !out.recur.day) out.recur.day = anchor.getDate();
    if (!out.due_day) out.due_day = firstOccurrence(out.recur, today);
  }
  if (out.due_time && !out.due_day) out.due_day = today;

  out.title = s.replace(/\s+/g, ' ').trim();
  if (out.due_day) out.chips.push(dueLabel(out.due_day, out.due_time ?? null, today));
  if (out.recur) out.chips.push(recurLabel(out.recur));
  if (out.priority) out.chips.push(`P${out.priority}`);
  if (out.project) out.chips.push(`#${out.project}`);
  return out;
}

/** "12 Dec" with no year: this year, or next year if already past. */
function futureDate(now: Date, month: number, day: number) {
  const today = toDay(now);
  const d = monthDay(now.getFullYear(), month, day);
  return d >= today ? d : monthDay(now.getFullYear() + 1, month, day);
}

// ---------- board (Kanban) ----------

export type GroupBy = 'stage' | 'priority' | 'due' | 'project';
export type BoardTask = TaskLite & { stage?: string | null; project_id?: string | null };
export type Column<T> = { key: string; title: string; tasks: T[] };
/** What dropping a card into a column does: complete it, patch fields, or nothing (e.g. "Overdue" isn't a target). */
export type Drop = { complete: true } | { reopen?: boolean; set: { stage?: string | null; priority?: Priority; due_day?: string | null; project_id?: string | null } } | null;

/**
 * Columns for the board. stage: To do / Doing / Done (Done = done_at, shows whatever done tasks are passed in);
 * priority: P1–P4; due: Overdue / Today / Upcoming / No date; project: Inbox + each list. Only stage shows done tasks.
 */
export function boardColumns<T extends BoardTask>(tasks: T[], by: GroupBy, today: string, projects: { id: string; name: string }[] = []): Column<T>[] {
  const open = tasks.filter((t) => !t.done_at).sort(compareTasks);
  const cols = (defs: [string, string, (t: T) => boolean][]) => defs.map(([key, title, f]) => ({ key, title, tasks: open.filter(f) }));
  switch (by) {
    case 'priority':
      return cols([1, 2, 3, 4].map((p) => [`p${p}`, `P${p}`, (t) => t.priority === p]));
    case 'due':
      return cols([
        ['overdue', 'Overdue', (t) => !!t.due_day && t.due_day < today], ['today', 'Today', (t) => t.due_day === today],
        ['upcoming', 'Upcoming', (t) => !!t.due_day && t.due_day > today], ['none', 'No date', (t) => !t.due_day],
      ]);
    case 'project':
      return cols([['inbox', 'Inbox', (t) => !t.project_id], ...projects.map((p): [string, string, (t: T) => boolean] => [p.id, p.name, (t) => t.project_id === p.id])]);
    default:
      return [
        ...cols([['todo', 'To do', (t) => t.stage !== 'doing'], ['doing', 'Doing', (t) => t.stage === 'doing']]),
        { key: 'done', title: 'Done', tasks: tasks.filter((t) => !!t.done_at).sort((a, b) => (b.done_at ?? 0) - (a.done_at ?? 0)) },
      ];
  }
}

/** The change for moving a card into column `key` of a board grouped `by`. */
export function dropInto(by: GroupBy, key: string, today: string): Drop {
  if (by === 'stage') return key === 'done' ? { complete: true } : { reopen: true, set: { stage: key === 'doing' ? 'doing' : null } };
  if (by === 'priority') return { set: { priority: Number(key.slice(1)) as Priority } };
  if (by === 'due') return key === 'today' ? { set: { due_day: today } } : key === 'upcoming' ? { set: { due_day: addDays(today, 1) } } : key === 'none' ? { set: { due_day: null } } : null;
  return { set: { project_id: key === 'inbox' ? null : key } };
}

/** A task/checklist title needs at least one letter or digit ("6pm p1" alone parses to an empty title). */
export const validTitle = (t: string | null | undefined) => !!t && /[\p{L}\p{N}]/u.test(t);
