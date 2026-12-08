import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router } from 'expo-router';
import { allPRs, getActiveWorkout, getPlan, listRoutines, listWorkouts, startWorkout, workoutCalories } from '@/database/repositories/workouts';
import { round, weightOut } from '@/utils/units';
import { latestValue } from '@/database/repositories/body';
import { ExercisePicker } from '@/components/ExercisePicker';
import { PastWorkoutSheet } from '@/components/PastWorkoutSheet';
import { DAY_NAMES, PlanDayEditor } from '@/components/PlanDayEditor';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Card, CardSection, Icon, Row, RowItem, Screen, T } from '@/components/ui';
import { fmtDuration, fmtWeight } from '@/utils/units';
import { rescheduleNotifications } from '@/services/notifications';
import { weekStart } from '@/features/analytics/summary';

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export default function WorkoutTab() {
  const c = useColors();
  const { units, goals } = useSettings();
  const [browse, setBrowse] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);
  const [allPr, setAllPr] = useState(false);
  const [editDay, setEditDay] = useState<number | null>(null);
  const { data, reload } = useQuery(async () => {
    const [active, routines, history, plan, kg, prs] = await Promise.all([getActiveWorkout(), listRoutines(), listWorkouts(30), getPlan(), latestValue('weight'), allPRs()]);
    return { active, routines, history, plan, kg, prs };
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
  const weekDone = data?.history.filter((w) => w.start_time >= weekStart()).length ?? 0;

  return (
    <Screen>
      {/* today */}
      {data?.active ? (
        <Card accent onPress={() => router.push('/workout/active')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="timer-outline" color={c.accent} size={26} />
          <View style={{ flex: 1 }}><T v="h3">{data.active.name} in progress</T><T v="small">Tap to continue logging</T></View>
          <Icon name="chevron-forward" color={c.muted} />
        </Card>
      ) : (
        <Card accent={todays.length > 0} style={{ gap: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small" color={c.accent}>TODAY · {DAY_NAMES[today].toUpperCase()}</T>
            {doneToday && <Row gap={4}><Icon name="checkmark-circle" size={16} color={c.good} /><T v="small" color={c.good}>Done</T></Row>}
          </Row>
          <T v="h1">{todays.length ? todays.map((p) => p.name).join(' + ') : data?.plan.length ? 'Rest day' : 'Free training'}</T>
          {todays.length > 0 && <T v="muted">{todays.reduce((s, p) => s + p.count, 0)} exercises · sets pre-filled from last time</T>}
          <Btn title={todays.length ? 'Start workout' : 'Start empty workout'} icon="play" onPress={() => start(todays.map((p) => p.routine_id))} style={{ paddingVertical: 16 }} />
        </Card>
      )}

      {/* compact week plan: one row of day chips */}
      <CardSection title="Weekly plan" icon="calendar-outline" right={<T v="small">{weekDone}/{goals.weeklyGym} this week</T>}>
        <Row style={{ justifyContent: 'space-between' }} gap={4}>
          {WEEK_ORDER.map((dow) => {
            const day = data?.plan.filter((p) => p.dow === dow) ?? [];
            const isToday = dow === today;
            return (
              <Pressable key={dow} onPress={() => setEditDay(dow)} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                <T v="small" color={isToday ? c.accent : c.muted}>{DAY_NAMES[dow].slice(0, 3)}</T>
                <View style={{
                  width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: day.length ? c.accent : c.surface2, borderWidth: isToday ? 2 : 0, borderColor: day.length ? c.text : c.accent,
                }}>
                  {day.length ? <Icon name="barbell" size={18} color={c.accentText} /> : <T v="small" color={c.muted}>–</T>}
                </View>
                <T v="small" numberOfLines={1} style={{ fontSize: 10 }}>{day.length ? day.map((p) => p.name).join('+').slice(0, 6) : 'Rest'}</T>
              </Pressable>
            );
          })}
        </Row>
        <T v="small">Tap a day to assign routines.</T>
      </CardSection>

      {/* routines */}
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3">Routines</T>
        <Btn small kind="ghost" icon="add" title="New" onPress={() => router.push('/workout/routine')} />
      </Row>
      {data?.routines.length === 0 ? (
        <Card onPress={() => router.push('/workout/routine')} style={{ alignItems: 'center', paddingVertical: 24, borderStyle: 'dashed' }}>
          <Icon name="add-circle-outline" size={30} color={c.accent} />
          <T v="h3">Create your first routine</T>
          <T v="small" style={{ textAlign: 'center' }}>e.g. Chest, Legs, Back: your exercises, sets and reps</T>
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {data?.routines.map((r) => (
            <Card key={r.id} style={{ width: '48%', gap: 6 }}
              onPress={() => router.push({ pathname: '/workout/routine', params: { id: r.id } })}>
              <Icon name="list" color={c.accent} />
              <T v="h3" numberOfLines={1}>{r.name}</T>
              <T v="small">{r.count} exercises</T>
              <Btn small kind="secondary" icon="play" title="Start" onPress={() => (data.active ? Alert.alert('Workout in progress', 'Finish your current workout first.') : start(r.id))} />
            </Card>
          ))}
        </View>
      )}

      <Card style={{ paddingVertical: 4 }}>
        <RowItem icon="create-outline" title="Log a past workout" sub="Forgot your phone? Enter the day, time, exercises, weights and reps"
          onPress={() => (data?.active ? Alert.alert('Workout in progress', 'Finish your current workout first.') : setPastOpen(true))} />
        <RowItem icon="search" title="Exercise library" sub="History, records and strength trend per exercise" onPress={() => setBrowse(true)} last />
      </Card>

      {(data?.prs.length ?? 0) > 0 && (
        <CardSection title="Personal records" icon="trophy" color={c.warn} right={<T v="small">{data!.prs.length} exercises</T>}>
          {data!.prs.slice(0, allPr ? undefined : 5).map((p, i) => (
            <Pressable key={p.exercise_id} onPress={() => router.push({ pathname: '/workout/exercise', params: { id: p.exercise_id } })}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ flex: 1 }}>
                <T numberOfLines={1}>{p.name}</T>
                <T v="small">{p.max ? `est. max ~${round(weightOut(p.max.value, units), 1)} ${units.weight} · ` : ''}{p.sessions} session{p.sessions === 1 ? '' : 's'}</T>
              </View>
              <T v="h3" color={c.warn}>{p.heaviest ? `${round(weightOut(p.heaviest.weight_kg, units), 1)} ${units.weight} × ${p.heaviest.reps}` : p.reps ? `${p.reps.reps} reps` : '—'}</T>
            </Pressable>
          ))}
          {data!.prs.length > 5 && (
            <Pressable onPress={() => setAllPr(!allPr)} hitSlop={8}><T v="small" color={c.accent}>{allPr ? 'Show less' : `Show all ${data!.prs.length}`}</T></Pressable>
          )}
        </CardSection>
      )}

      <T v="h3">History</T>
      {data?.history.length === 0 && <Card><T v="muted">Finished workouts appear here.</T></Card>}
      {data?.history.map((w) => (
        <Card key={w.id} onPress={() => router.push(`/workout/${w.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: `${c.accent}22`, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="barbell" color={c.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="h3" numberOfLines={1}>{w.name}</T>
            <T v="small">{new Date(w.start_time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} · {fmtDuration(((w.end_time ?? w.start_time) - w.start_time) / 1000)} · {w.sets} sets</T>
          </View>
          <View style={{ alignItems: 'flex-end' }}><T v="h3">~{Math.round(workoutCalories(w.start_time, w.end_time, data.kg))}</T><T v="small">kcal</T></View>
        </Card>
      ))}

      <PastWorkoutSheet visible={pastOpen} routines={data?.routines ?? []} onClose={() => setPastOpen(false)} />
      <ExercisePicker visible={browse} onClose={() => setBrowse(false)} onPick={(e) => { setBrowse(false); router.push({ pathname: '/workout/exercise', params: { id: e.id } }); }} />
      <PlanDayEditor dow={editDay} selected={data?.plan.filter((p) => p.dow === editDay).map((p) => p.routine_id) ?? []}
        onClose={(changed) => { setEditDay(null); if (changed) { reload(); rescheduleNotifications(); } }} />
    </Screen>
  );
}
