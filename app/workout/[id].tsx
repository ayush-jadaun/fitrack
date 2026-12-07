import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { deleteWorkout, e1rm, workoutCalories, workoutDetail } from '@/database/repositories/workouts';
import { latestValue } from '@/database/repositories/body';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Card, CardSection, Icon, Row, Screen, Stat, T } from '@/components/ui';
import { Button } from '@/components/nm/button';
import { Badge } from '@/components/nm/badge';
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
      <Card>
        <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
          <Stat label="Duration" value={fmtDuration(((w.end_time ?? w.start_time) - w.start_time) / 1000)} />
          <Stat label="Volume" value={fmtWeight(volume, units, 0)} color={c.accent} />
        </Row>
        <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
          <Stat label="Sets" value={`${work.length}`} />
          <Stat label="Calories" value={`${Math.round(workoutCalories(w.start_time, w.end_time, kg))}`} sub="estimated" />
        </Row>
      </Card>
      {w.exercises.map((ex) => {
        const best = Math.max(0, ...ex.sets.filter((s) => s.set_type !== 'warmup').map((s) => e1rm(s.weight_kg, s.reps)));
        return (
          <CardSection key={ex.id} title={ex.name} icon="barbell-outline" right={best ? <Badge variant="secondary">{`e1RM ${round(weightOut(best, units), 1)} ${units.weight}`}</Badge> : undefined}>
            {ex.sets.map((s, i) => (
              <Row key={s.id} style={{ paddingVertical: 6, borderTopWidth: 1, borderColor: c.border }}>
                <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <T v="h3" color={s.set_type === 'warmup' ? c.warn : s.set_type === 'working' ? c.text : c.danger}>{TYPE[s.set_type] || i + 1}</T>
                </View>
                <T style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{round(weightOut(s.weight_kg, units), 2)} {units.weight} × {s.reps}</T>
              </Row>
            ))}
            <Button variant="ghost" size="sm" color={c.accent} iconLeft={<Icon name="trending-up" size={16} color={c.accent} />}
              onPress={() => router.push({ pathname: '/workout/exercise', params: { id: ex.exercise_id } })} style={{ alignSelf: 'flex-start' }}>Exercise progress</Button>
          </CardSection>
        );
      })}
      {w.notes ? <CardSection title="Notes" icon="document-text-outline"><T>{w.notes}</T></CardSection> : null}
      <Button variant="ghost" fullWidth color={c.danger} iconLeft={<Icon name="trash-outline" size={18} color={c.danger} />} onPress={() => Alert.alert('Delete workout?', 'This cannot be undone.', [
        { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteWorkout(w.id); router.back(); } },
      ])}>Delete workout</Button>
      <T v="small" color={c.muted}>Volume = weight × reps summed over working sets (warm-ups excluded).</T>
    </Screen>
  );
}
