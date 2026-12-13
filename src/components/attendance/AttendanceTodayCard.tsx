import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { dayKey } from '@/database/db';
import { dayClasses, subjectStats } from '@/database/repositories/attendance';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Icon, Row, T } from '@/components/ui';
import { DayClasses } from './DayClasses';

/** Today screen: today's classes with one-tap marking, plus subjects below their minimum. Hidden when there's nothing to show. */
export function AttendanceTodayCard() {
  const c = useColors();
  // "today" is read at load time (every focus), not frozen at mount
  const { data, reload } = useQuery(async () => {
    const day = dayKey();
    const [view, s] = await Promise.all([dayClasses(day), subjectStats()]);
    return { view, s, day };
  });
  if (!data) return null;
  const { view, s, day } = data;

  // Stays off Today until attendance is set up (start from the Attendance tab), and on days with nothing to do
  // (holidays, weekends) unless a subject is below its minimum.
  if (!s.stats.length) return null;
  const risk = s.atRisk.filter((x) => x.standing === 'risk');
  if (!view.classes.length && !risk.length) return null;
  return (
    <Card style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Icon name="school" size={18} color={c.accent} /><T v="h3">Classes</T></Row>
        <Pressable onPress={() => router.push('/attendance')} hitSlop={8}>
          <T v="small">{s.overall == null ? 'Attendance ›' : `Overall ${Math.round(s.overall)}% ›`}</T>
        </Pressable>
      </Row>
      {view.classes.length ? (
        <DayClasses classes={view.classes} day={day} onChange={reload} />
      ) : (
        <T v="small">{view.holiday ? `No classes · ${view.holiday}` : 'No classes today'}</T>
      )}
      {risk.length > 0 && (
        <T v="small" color={c.danger}>{`Below minimum: ${risk.map((x) => `${x.name} ${Math.round(x.pct ?? 0)}%`).join(' · ')}`}</T>
      )}
    </Card>
  );
}
