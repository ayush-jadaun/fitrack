import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { listWorkouts, syncGoalAchievements, workoutCalories, workoutDetail, workoutNewPRs, e1rm } from '@/database/repositories/workouts';
import { latestValue } from '@/database/repositories/body';
import { weekStart } from '@/features/analytics/summary';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Card, Loading, Row, T } from '@/components/ui';
import { Button } from '@/components/nm/button';
import { celebrate, useCountUp } from '@/components/motion';
import { fmtDuration, round, weightOut } from '@/utils/units';

const ordinal = (n: number) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

/** Shown right after finishing a workout (Hevy / Bevel pattern): a moment of reward, then the numbers. */
export default function WorkoutDone() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useSettings((s) => s.units);
  const weeklyGym = useSettings((s) => s.goals.weeklyGym);
  const { data } = useQuery(async () => {
    const [w, kg, week, prs, goals] = await Promise.all([workoutDetail(id), latestValue('weight'), listWorkouts(50, weekStart(), Date.now() + 1), workoutNewPRs(id), syncGoalAchievements()]);
    return { w, kg, nth: week.length, prs, goals };
  }, [id]);
  useEffect(() => { if (data?.w) celebrate(); }, [data?.w]);
  const kcal = useCountUp(data?.w ? workoutCalories(data.w.start_time, data.w.end_time, data.kg) : 0, 900);
  if (!data?.w) return <Loading />;
  const { w, nth, prs, goals } = data;
  const exName = (eid: string) => w.exercises.find((e) => e.exercise_id === eid)?.name ?? '';
  const kgs = (k: number) => `${round(weightOut(k, units), 1)} ${units.weight}`;
  const sets = w.exercises.flatMap((e) => e.sets).filter((s) => s.set_type !== 'warmup');
  const stats = [
    { label: 'Duration', value: fmtDuration(((w.end_time ?? w.start_time) - w.start_time) / 1000) },
    { label: 'Burned', value: `~${Math.round(kcal)} kcal` },
    { label: 'Exercises', value: `${w.exercises.length}` },
    { label: 'Sets', value: `${sets.length}` },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {/* scrolls: many PRs + goals used to push Done off the screen */}
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 40, paddingBottom: 16, paddingHorizontal: 20, gap: 20 }}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Animated.View entering={ZoomIn.springify().damping(10)}
          style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: `${c.accent}22`, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="trophy" size={40} color={c.accent} />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(150)} style={{ alignItems: 'center', gap: 4 }}>
          <T v="h1">{prs.length ? `${prs.length} new PR${prs.length === 1 ? '' : 's'}!` : 'Nice work!'}</T>
          <T v="muted">{`Your ${ordinal(nth)} workout this week${weeklyGym ? ` · goal ${weeklyGym}` : ''}`}</T>
        </Animated.View>
      </View>

      <Animated.View entering={FadeInDown.delay(300)}>
        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
            {stats.map((s) => (
              <View key={s.label} style={{ width: '50%', gap: 2 }}>
                <T v="small">{s.label.toUpperCase()}</T>
                <T v="h2">{s.value}</T>
              </View>
            ))}
          </View>
        </Card>
      </Animated.View>

      {goals.length > 0 && (
        <Animated.View entering={FadeInDown.delay(340)}>
          <Card accent style={{ gap: 8 }}>
            <T v="small" color={c.accent}>GOAL REACHED</T>
            {goals.map((g) => (
              <Row key={g.id} gap={6}><Ionicons name="flag" size={14} color={c.accent} />
                <T style={{ flexShrink: 1 }}>{`${g.name} · ${kgs(g.target_kg)}${g.reps > 1 ? ` × ${g.reps}` : ''}`}</T></Row>
            ))}
            <T v="small">Set the next one in Workout → Strength goals.</T>
          </Card>
        </Animated.View>
      )}

      {prs.length > 0 && (
        <Animated.View entering={FadeInDown.delay(380)}>
          <Card accent style={{ gap: 10 }}>
            <T v="small" color={c.accent}>PERSONAL RECORDS</T>
            {prs.map((p) => (
              <Row key={p.exercise_id + p.kind} style={{ justifyContent: 'space-between' }}>
                <Row gap={6} style={{ flex: 1 }}><Ionicons name="trophy" size={14} color={c.warn} /><T numberOfLines={1} style={{ flexShrink: 1 }}>{exName(p.exercise_id)}</T></Row>
                <T v="small" color={c.text}>{p.kind === 'heaviest' ? `${kgs(p.set.weight_kg)} × ${p.set.reps} (was ${kgs(p.previous)})`
                  : p.kind === 'max' ? `est. max ${kgs(e1rm(p.set.weight_kg, p.set.reps))} (was ${kgs(p.previous)})`
                  : `${p.set.reps} reps (was ${p.previous})`}</T>
              </Row>
            ))}
          </Card>
        </Animated.View>
      )}

      <Animated.View entering={FadeInDown.delay(450)}>
        <Card style={{ gap: 10 }}>
          <T v="small">BEST SET PER EXERCISE</T>
          {w.exercises.slice(0, 6).map((ex) => {
            const best = ex.sets.filter((s) => s.set_type !== 'warmup').sort((a, b) => e1rm(b.weight_kg, b.reps) - e1rm(a.weight_kg, a.reps))[0];
            return (
              <Row key={ex.id} style={{ justifyContent: 'space-between' }}>
                <T numberOfLines={1} style={{ flex: 1 }}>{ex.name}</T>
                <T v="small" color={c.text}>{best ? (best.weight_kg ? `${round(weightOut(best.weight_kg, units), 1)} ${units.weight} × ${best.reps}` : `${best.reps} reps`) : '—'}</T>
              </Row>
            );
          })}
          {w.exercises.length > 6 && <T v="small">{`+${w.exercises.length - 6} more`}</T>}
        </Card>
      </Animated.View>
      </ScrollView>

      <View style={{ gap: 8, paddingHorizontal: 20, paddingTop: 8, paddingBottom: insets.bottom + 16 }}>
        <Button size="lg" fullWidth onPress={() => router.replace('/workout')}>Done</Button>
        <Button variant="ghost" fullWidth onPress={() => router.replace(`/workout/${w.id}`)}>Session review & details</Button>
      </View>
    </View>
  );
}
