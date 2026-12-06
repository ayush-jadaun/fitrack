import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { deleteWorkout, e1rm, workoutCalories, workoutDetail } from '@/database/repositories/workouts';
import { latestValue } from '@/database/repositories/body';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Row, Screen, Section, Stat, T } from '@/components/ui';
import { fmtDuration, fmtWeight, round, weightOut } from '@/utils/units';

const TYPE: Record<string, string> = { warmup: 'W', working: '', drop: 'D', failure: 'F' };

export default function WorkoutDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useSettings((s) => s.units);
  const { data } = useQuery(async () => ({ w: await workoutDetail(id), kg: await latestValue('weight') }), [id]);
  if (!data) return <Screen><T v="muted">Loading…</T></Screen>;
  const { w, kg } = data;
  if (!w) return <Screen><T v="muted">Workout not found.</T></Screen>;
  const work = w.exercises.flatMap((e) => e.sets).filter((s) => s.set_type !== 'warmup');
  const volume = work.reduce((a, s) => a + s.weight_kg * s.reps, 0);

  return (
    <Screen>
      <View>
        <T v="h1">{w.name}</T>
        <T v="muted">{new Date(w.start_time).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</T>
      </View>
      <Row style={{ flexWrap: 'wrap' }}>
        <Stat label="Duration" value={fmtDuration(((w.end_time ?? w.start_time) - w.start_time) / 1000)} />
        <Stat label="Volume" value={fmtWeight(volume, units, 0)} />
        <Stat label="Sets" value={`${work.length}`} />
        <Stat label="Calories" value={`${Math.round(workoutCalories(w.start_time, w.end_time, kg))}`} sub="estimated" />
      </Row>
      {w.exercises.map((ex) => {
        const best = Math.max(0, ...ex.sets.filter((s) => s.set_type !== 'warmup').map((s) => e1rm(s.weight_kg, s.reps)));
        return (
          <Section key={ex.id} title={ex.name} right={best ? <T v="small">e1RM {round(weightOut(best, units), 1)} {units.weight}</T> : undefined}>
            {ex.sets.map((s, i) => (
              <Row key={s.id}>
                <T v="muted" style={{ width: 24 }}>{TYPE[s.set_type] || i + 1}</T>
                <T>{round(weightOut(s.weight_kg, units), 2)} {units.weight} × {s.reps}</T>
              </Row>
            ))}
            <Btn small kind="ghost" title="Exercise progress" icon="trending-up" onPress={() => router.push({ pathname: '/workout/exercise', params: { id: ex.exercise_id } })} style={{ alignSelf: 'flex-start' }} />
          </Section>
        );
      })}
      {w.notes ? <Section title="Notes"><T>{w.notes}</T></Section> : null}
      <Btn title="Delete workout" icon="trash-outline" kind="ghost" onPress={() => Alert.alert('Delete workout?', 'This cannot be undone.', [
        { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteWorkout(w.id); router.back(); } },
      ])} />
      <T v="small" color={c.muted}>Volume = weight × reps summed over working sets (warm-ups excluded).</T>
    </Screen>
  );
}
