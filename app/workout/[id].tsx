import { View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router, useLocalSearchParams } from 'expo-router';
import { WorkoutReview } from '@/components/WorkoutReview';
import { deleteWorkout, reviewData, e1rm, reopenWorkout, workoutCalories, workoutDetail, workoutNewPRs } from '@/database/repositories/workouts';
import { latestValue } from '@/database/repositories/body';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Card, CardSection, Icon, Row, Screen, Stat, T, Loading } from '@/components/ui';
import { Button } from '@/components/nm/button';
import { Badge } from '@/components/nm/badge';
import { fmtDuration, round, weightOut } from '@/utils/units';

const TYPE: Record<string, string> = { warmup: 'W', working: '', drop: 'D', failure: 'F' };

export default function WorkoutDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useSettings((s) => s.units);
  const { data } = useQuery(async () => ({ w: await workoutDetail(id), kg: await latestValue('weight'), prs: await workoutNewPRs(id), review: await reviewData(0).then((d) => d.reviews.find((r) => r.id === id)) }), [id]);
  if (!data) return <Loading />;
  const { w, kg } = data;
  if (!w) return <Screen><T v="muted">Workout not found.</T></Screen>;
  const work = w.exercises.flatMap((e) => e.sets).filter((s) => s.set_type !== 'warmup');
  const edit = () => reopenWorkout(w.id).then(() => router.replace('/workout/active')).catch((e) => Alert.alert("Can't edit yet", String(e.message ?? e)));

  return (
    <Screen>
      <View>
        <T v="h1">{w.name}</T>
        <T v="muted">{new Date(w.start_time).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</T>
      </View>
      <Card>
        <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
          <Stat label="Duration" value={fmtDuration(((w.end_time ?? w.start_time) - w.start_time) / 1000)} />
          <Stat label="Burned" value={`~${Math.round(workoutCalories(w.start_time, w.end_time, kg))} kcal`} sub="counted on Home" color={c.carbs} />
        </Row>
        <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
          <Stat label="Exercises" value={`${w.exercises.length}`} />
          <Stat label="Sets" value={`${work.length}`} />
        </Row>
        <Button variant="outline" fullWidth onPress={edit} iconLeft={<Icon name="create-outline" size={18} />}>Edit · add exercises or sets</Button>
      </Card>
      {data.review && <WorkoutReview r={data.review} />}
      {w.exercises.map((ex) => {
        const best = Math.max(0, ...ex.sets.filter((s) => s.set_type !== 'warmup').map((s) => e1rm(s.weight_kg, s.reps)));
        return (
          <CardSection key={ex.id} title={ex.name} icon="barbell-outline" right={data.prs.some((p) => p.exercise_id === ex.exercise_id) ? <Badge variant="warning" icon={<Icon name="trophy" size={12} color={c.warn} />}>PR</Badge>
            : best ? <Badge variant="secondary">{`max ~${round(weightOut(best, units), 1)} ${units.weight}`}</Badge> : undefined}>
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
    </Screen>
  );
}
