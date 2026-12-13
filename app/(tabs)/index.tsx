import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useFocusEffect, useNavigation } from 'expo-router';
import { refreshWidgets } from '@/features/today/widgets';
import { useColors } from '@/components/theme';
import { Screen, T } from '@/components/ui';
import { AttendanceTodayCard } from '@/components/attendance/AttendanceTodayCard';
import { TasksTodayCard } from '@/components/tasks/TasksTodayCard';
import { HabitsTodayCard } from '@/components/habits/HabitsTodayCard';
import { MoneyTodayCard } from '@/components/money/MoneyTodayCard';
import { FitnessTodayCard } from '@/components/today/FitnessTodayCard';
import { WeeklyReviewCard } from '@/components/today/WeeklyReviewCard';

const greeting = (h: number) => (h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');
const TITLE_GONE = 64; // scroll offset at which the large greeting has slid under the header

/**
 * Today: one scroll across every tracker, most time-sensitive first (F-pattern):
 * week review (Sun/Mon only) → classes (only on class days / when at risk) → tasks due → habits → fitness → money.
 * Each module owns its card and hides or shrinks it when there's nothing to act on.
 * Header is Apple "Summary" style: eyebrow date + large greeting in the content, a small "Today" fades into the
 * nav bar once the greeting scrolls away.
 */
export default function Today() {
  const c = useColors();
  const navigation = useNavigation();
  const [now, setNow] = useState(() => new Date());
  const [compact, setCompact] = useState(false);

  useFocusEffect(useCallback(() => {
    setNow(new Date());
    refreshWidgets().catch(() => {});
  }, []));

  // roll the date over at midnight while the app stays open
  useEffect(() => {
    const next = new Date(now);
    next.setHours(24, 0, 1, 0);
    const t = setTimeout(() => setNow(new Date()), next.getTime() - now.getTime());
    return () => clearTimeout(t);
  }, [now]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (compact
        ? <Animated.Text entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>Today</Animated.Text>
        : null),
    });
  }, [navigation, compact, c.text]);

  return (
    <Screen onScroll={(e) => setCompact(e.nativeEvent.contentOffset.y > TITLE_GONE)} style={{ paddingTop: 4 }}>
      <View accessibilityRole="header" style={{ gap: 2, marginTop: 4 }}>
        <T v="small" color={c.accent} style={{ fontSize: 13, fontWeight: '600', letterSpacing: 0.8 }}>
          {now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()}
        </T>
        <T v="h1" style={{ fontSize: 34, lineHeight: 40, letterSpacing: -0.6 }}>{greeting(now.getHours())}</T>
      </View>
      <WeeklyReviewCard />
      <AttendanceTodayCard />
      <TasksTodayCard />
      <HabitsTodayCard />
      <FitnessTodayCard />
      <MoneyTodayCard />
    </Screen>
  );
}
