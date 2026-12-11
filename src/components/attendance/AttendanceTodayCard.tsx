import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Illustration } from '@/components/art/Illustration';
import { router } from 'expo-router';
import { dayKey } from '@/database/db';
import { dayClasses, subjectStats } from '@/database/repositories/attendance';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Icon, Row, T } from '@/components/ui';
import { DayClasses } from './DayClasses';

/** Today screen: today's classes with one-tap marking, plus subjects below their minimum. */
export function AttendanceTodayCard() {
  const c = useColors();
  const [day] = useState(() => dayKey());
  const { data, reload } = useQuery(async () => ({ view: await dayClasses(day), s: await subjectStats() }), [day]);
  if (!data) return null;
  const { view, s } = data;

  if (!s.stats.length) {
    return (
      <Card onPress={() => router.push('/attendance/setup')} style={{ gap: 6 }}>
        <View style={{ alignItems: 'center' }}><Illustration name="attendance" size={120} /></View>
        <Row gap={8}>
          <Icon name="school-outline" size={18} color={c.accent} />
          <T v="h3" style={{ flex: 1 }}>Set up attendance</T>
          <Icon name="chevron-forward" size={16} color={c.muted} />
        </Row>
        <T v="small">Add your subjects and timetable to track the 75% rule.</T>
      </Card>
    );
  }

  const risk = s.atRisk.filter((x) => x.standing === 'risk');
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
