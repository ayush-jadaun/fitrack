import { useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { getActiveWorkout, listRoutines, listWorkouts, startWorkout } from '@/database/repositories/workouts';
import { ExercisePicker } from '@/components/ExercisePicker';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { Btn, Empty, Item, Row, Screen, Section, T } from '@/components/ui';
import { fmtDuration, fmtWeight } from '@/utils/units';

export default function WorkoutTab() {
  const units = useSettings((s) => s.units);
  const [browse, setBrowse] = useState(false);
  const { data } = useQuery(async () => {
    const [active, routines, history] = await Promise.all([getActiveWorkout(), listRoutines(), listWorkouts(50)]);
    return { active, routines, history };
  });

  const start = async (routineId?: string) => {
    try {
      await startWorkout(routineId);
      router.push('/workout/active');
    } catch (e) { Alert.alert('Could not start', String(e)); }
  };

  return (
    <Screen>
      {data?.active ? (
        <Btn title={`Continue: ${data.active.name}`} icon="play" onPress={() => router.push('/workout/active')} />
      ) : (
        <Btn title="Start empty workout" icon="add" onPress={() => start()} />
      )}

      <Section title="Routines" right={<Btn small kind="ghost" icon="add" title="New" onPress={() => router.push('/workout/routine')} />}>
        {data?.routines.length === 0 && <Empty text="Create a routine like Push Day to start workouts in one tap." />}
        {data?.routines.map((r) => (
          <Item key={r.id} icon="list-outline" title={r.name} sub={`${r.count} exercises${r.notes ? ` · ${r.notes}` : ''}`}
            onPress={() => data.active
              ? Alert.alert('Workout in progress', 'Finish your current workout first.')
              : Alert.alert(r.name, undefined, [
                { text: 'Edit', onPress: () => router.push({ pathname: '/workout/routine', params: { id: r.id } }) },
                { text: 'Cancel', style: 'cancel' },
                { text: 'Start', onPress: () => start(r.id) },
              ])}
          />
        ))}
      </Section>

      <Section title="Exercises">
        <Item icon="search-outline" title="Browse library & progress" sub="Per-exercise history, PRs and 1RM trend" onPress={() => setBrowse(true)} />
      </Section>

      <Section title="History">
        {data?.history.length === 0 && <Empty text="Completed workouts appear here." />}
        {data?.history.map((w) => (
          <Item key={w.id} icon="barbell-outline" title={w.name}
            sub={`${new Date(w.start_time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtDuration(((w.end_time ?? w.start_time) - w.start_time) / 1000)} · ${w.sets} sets`}
            right={<T v="muted">{fmtWeight(w.volume, units, 0)}</T>}
            onPress={() => router.push(`/workout/${w.id}`)} />
        ))}
      </Section>
      <ExercisePicker visible={browse} onClose={() => setBrowse(false)} onPick={(e) => { setBrowse(false); router.push({ pathname: '/workout/exercise', params: { id: e.id } }); }} />
    </Screen>
  );
}
