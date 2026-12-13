import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { refreshWidgets } from '@/features/today/widgets';
import { Row, Screen, T } from '@/components/ui';
import { AttendanceTodayCard } from '@/components/attendance/AttendanceTodayCard';
import { TasksTodayCard } from '@/components/tasks/TasksTodayCard';
import { HabitsTodayCard } from '@/components/habits/HabitsTodayCard';
import { MoneyTodayCard } from '@/components/money/MoneyTodayCard';
import { FitnessTodayCard } from '@/components/today/FitnessTodayCard';
import { WeeklyReviewCard } from '@/components/today/WeeklyReviewCard';

const greeting = (h: number) => (h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

/**
 * Today: one scroll across every tracker, most time-sensitive first (F-pattern):
 * week review (Sun/Mon only) → classes (only on class days / when at risk) → tasks due → habits → fitness → money.
 * Each module owns its card and hides or shrinks it when there's nothing to act on.
 */
export default function Today() {
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    setNow(new Date());
    refreshWidgets().catch(() => {});
  }, []));
  return (
    <Screen sticky={
      <Row gap={8} style={{ justifyContent: 'space-between' }}>
        <T v="h3">{greeting(now.getHours())}</T>
        <T v="small">{now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</T>
      </Row>
    } style={{ paddingTop: 12 }}>
      <WeeklyReviewCard />
      <AttendanceTodayCard />
      <TasksTodayCard />
      <HabitsTodayCard />
      <FitnessTodayCard />
      <MoneyTodayCard />
    </Screen>
  );
}
