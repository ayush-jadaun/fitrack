import { View } from 'react-native';
import { router } from 'expo-router';
import { workoutCalories, type WorkoutSummary } from '@/database/repositories/workouts';
import { useColors } from './theme';
import { Card, Icon, T } from './ui';
import { fmtDuration } from '@/utils/units';

/** One finished workout in a list (Workout tab and the full history screen). */
export function WorkoutRow({ w, kg }: { w: WorkoutSummary; kg: number | null }) {
  const c = useColors();
  return (
    <Card onPress={() => router.push(`/workout/${w.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: `${c.accent}22`, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="barbell" color={c.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="h3" numberOfLines={1}>{w.name}</T>
        <T v="small">{new Date(w.start_time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} · {fmtDuration(((w.end_time ?? w.start_time) - w.start_time) / 1000)} · {w.sets} sets</T>
      </View>
      <View style={{ alignItems: 'flex-end' }}><T v="h3">~{Math.round(workoutCalories(w.start_time, w.end_time, kg))}</T><T v="small">kcal</T></View>
    </Card>
  );
}
