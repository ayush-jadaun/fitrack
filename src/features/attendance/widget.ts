import { dayKey } from '@/database/db';
import { dayClasses, subjectStats } from '@/database/repositories/attendance';
import type { WidgetItem, WidgetTone } from '../../../modules/kaizen-bridge';

const TONE: Record<string, WidgetTone> = { risk: 'bad', edge: 'warn', safe: 'good', none: 'muted' };

/** Attendance lines for the home-screen widget: overall % + lowest subject, then today's next class. */
export async function attendanceWidgetItems(): Promise<WidgetItem[]> {
  const [{ stats, overall, lowest }, today] = await Promise.all([subjectStats(), dayClasses(dayKey())]);
  if (!stats.length) return [];
  const items: WidgetItem[] = [{
    label: 'Attendance', value: overall == null ? '–' : `${Math.round(overall)}%`,
    sub: lowest?.pct != null ? `Lowest: ${lowest.name} ${Math.round(lowest.pct)}%` : undefined,
    tone: lowest ? TONE[lowest.standing] : 'muted', progress: overall == null ? undefined : overall / 100, url: 'kaizen://attendance',
  }];
  const hhmm = new Date().toTimeString().slice(0, 5);
  const next = today.classes.find((c) => !c.status && (c.end_time ?? c.start ?? '') >= hhmm) ?? today.classes.find((c) => !c.status);
  if (next) {
    items.push({ label: 'Next class', value: next.name, sub: next.start ? `${next.start}${next.end_time ? `–${next.end_time}` : ''}` : undefined, tone: 'accent', url: 'kaizen://attendance' });
  } else if (today.classes.length) {
    items.push({ label: 'Classes today', value: `${today.classes.length} marked`, tone: 'good', url: 'kaizen://attendance' });
  }
  return items;
}

export type UpcomingClass = { n: string; s: number; e: number };
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00`).getTime();

/** The next few classes (epoch ms), today first, for Siri ("What's my next class") and the class countdown. */
export async function upcomingClasses(limit = 4): Promise<UpcomingClass[]> {
  const out: UpcomingClass[] = [];
  const now = Date.now();
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  for (let i = 0; i < 7 && out.length < limit; i++, d.setDate(d.getDate() + 1)) {
    const day = dayKey(d);
    for (const c of (await dayClasses(day)).classes) {
      if (!c.start || c.status === 'cancelled') continue;
      const s = at(day, c.start);
      const e = c.end_time ? at(day, c.end_time) : s + 3_600_000;
      if (e > now) out.push({ n: c.name, s, e });
    }
  }
  return out.slice(0, limit);
}
