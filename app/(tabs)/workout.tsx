import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { getActiveWorkout, getPlan, listRoutines, listWorkouts, startWorkout } from '@/database/repositories/workouts';
import { ExercisePicker } from '@/components/ExercisePicker';
import { DAY_NAMES, PlanDayEditor } from '@/components/PlanDayEditor';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Empty, Icon, Item, Row, Screen, Section, T } from '@/components/ui';
import { fmtDuration, fmtWeight } from '@/utils/units';
import { rescheduleNotifications } from '@/services/notifications';

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export default function WorkoutTab() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const [browse, setBrowse] = useState(false);
  const [editDay, setEditDay] = useState<number | null>(null);
  const { data, reload } = useQuery(async () => {
    const [active, routines, history, plan] = await Promise.all([getActiveWorkout(), listRoutines(), listWorkouts(50), getPlan()]);
    return { active, routines, history, plan };
  });

  const start = async (routineIds: string | string[] = []) => {
    try {
      await startWorkout(routineIds);
      router.push('/workout/active');
    } catch (e) { Alert.alert('Could not start', String(e)); }
  };

  const today = new Date().getDay();
  const todays = data?.plan.filter((p) => p.dow === today) ?? [];
  const doneToday = data?.history.some((w) => new Date(w.start_time).toDateString() === new Date().toDateString());

  return (
    <Screen>
      {data?.active ? (
        <Btn title={`Continue: ${data.active.name}`} icon="play" onPress={() => router.push('/workout/active')} />
      ) : todays.length ? (
        <View style={{ gap: 8 }}>
          <T v="small">TODAY · {DAY_NAMES[today].toUpperCase()}{doneToday ? ' · DONE ✓' : ''}</T>
          <Btn title={`Start ${todays.map((p) => p.name).join(' + ')}`} icon="play" onPress={() => start(todays.map((p) => p.routine_id))} style={{ paddingVertical: 18 }} />
          <Btn small kind="ghost" icon="add" title="Or start an empty workout" onPress={() => start()} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {data?.plan.length ? <T v="small">TODAY IS A REST DAY</T> : null}
          <Btn title="Start empty workout" icon="add" onPress={() => start()} />
        </View>
      )}

      <Section title="Weekly plan">
        {WEEK_ORDER.map((dow) => {
          const day = data?.plan.filter((p) => p.dow === dow) ?? [];
          return (
            <Pressable key={dow} onPress={() => setEditDay(dow)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.border }}>
              <View style={{
                width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
                backgroundColor: dow === today ? c.accent : c.surface,
              }}>
                <T v="h3" color={dow === today ? c.accentText : c.text}>{DAY_NAMES[dow].slice(0, 3)}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T v={day.length ? 'body' : 'muted'}>{day.length ? day.map((p) => p.name).join(' + ') : 'Rest'}</T>
                {day.length > 0 && <T v="small">{day.reduce((s, p) => s + p.count, 0)} exercises</T>}
              </View>
              <Icon name="create-outline" size={18} color={c.muted} />
            </Pressable>
          );
        })}
      </Section>

      <Section title="Routines" right={<Btn small kind="ghost" icon="add" title="New" onPress={() => router.push('/workout/routine')} />}>
        {data?.routines.length === 0 && <Empty text="Create routines like Chest, Legs, Back, each with your own exercises, sets and reps. Then assign them to days above." />}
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
      <PlanDayEditor dow={editDay} selected={data?.plan.filter((p) => p.dow === editDay).map((p) => p.routine_id) ?? []}
        onClose={(changed) => { setEditDay(null); if (changed) { reload(); rescheduleNotifications(); } }} />
    </Screen>
  );
}
