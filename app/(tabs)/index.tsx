import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { dayKey } from '@/database/db';
import { dayLogs, sumMacros } from '@/database/repositories/nutrition';
import { getPlan } from '@/database/repositories/workouts';
import { stepsOn } from '@/services/health';
import { refreshWidgets } from '@/features/today/widgets';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Card, Icon, Row, Screen, T } from '@/components/ui';
import { AttendanceTodayCard } from '@/components/attendance/AttendanceTodayCard';
import { TasksTodayCard } from '@/components/tasks/TasksTodayCard';
import { HabitsTodayCard } from '@/components/habits/HabitsTodayCard';
import { MoneyTodayCard } from '@/components/money/MoneyTodayCard';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const greeting = (h: number) => (h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

/** Fitness at a glance: calories left, protein, today's training. Tap for the full Fitness tab. */
function FitnessTodayCard() {
  const c = useColors();
  const goals = useSettings((s) => s.goals);
  const { data } = useQuery(async () => {
    const today = dayKey();
    const [logs, plan, steps] = await Promise.all([dayLogs(today), getPlan(), stepsOn(today).catch(() => null)]);
    const dow = new Date().getDay();
    return { m: sumMacros(logs.map((l) => l.m)), training: plan.filter((p) => p.dow === dow).map((p) => p.name), steps };
  });
  if (!data) return null;
  const left = Math.round(goals.kcal - data.m.kcal);
  return (
    <Card onPress={() => router.push('/fitness')} style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Icon name="barbell" size={18} color={c.accent} /><T v="h3">Fitness</T></Row>
        <T v="small">{data.training.length ? data.training.join(' + ') : 'Rest day'}</T>
      </Row>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <T v="h1" color={left >= 0 ? c.text : c.danger}>{left >= 0 ? `${left}` : `+${-left}`}</T>
          <T v="small">{left >= 0 ? 'kcal left' : 'kcal over'}</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="h3">{`${Math.round(data.m.protein)} / ${goals.protein} g`}</T>
          <T v="small">protein</T>
        </View>
      </Row>
      <Bar value={data.m.kcal} max={goals.kcal} />
      {data.steps != null && <T v="small">{`${data.steps.toLocaleString()} / ${goals.steps.toLocaleString()} steps`}</T>}
    </Card>
  );
}

/** Today: one scroll across every tracker. Each module owns its card. */
export default function Today() {
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => {
    setNow(new Date());
    refreshWidgets().catch(() => {});
  }, []));
  return (
    <Screen>
      <View style={{ gap: 2 }}>
        <T v="h2">{greeting(now.getHours())}</T>
        <T v="muted">{`${DAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`}</T>
      </View>
      <AttendanceTodayCard />
      <TasksTodayCard />
      <HabitsTodayCard />
      <FitnessTodayCard />
      <MoneyTodayCard />
    </Screen>
  );
}
