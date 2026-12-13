import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router } from 'expo-router';
import { allPRs, goalsWithProgress, getActiveWorkout, getPlan, listRoutines, listWorkouts, startWorkout } from '@/database/repositories/workouts';
import { latestValue } from '@/database/repositories/body';
import { ExercisePicker } from '@/components/ExercisePicker';
import { PastWorkoutSheet } from '@/components/PastWorkoutSheet';
import { WorkoutRow } from '@/components/WorkoutRow';
import { DAY_NAMES, PlanDayEditor } from '@/components/PlanDayEditor';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Card, CardSection, Icon, Row, RowItem, Screen, Section, T } from '@/components/ui';
import { haptic } from '@/components/motion';
import { ReminderBell } from '@/components/ReminderBell';
import { rescheduleNotifications } from '@/services/notifications';
import { weekStart } from '@/features/analytics/summary';

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export default function WorkoutTab() {
  const c = useColors();
  const { goals } = useSettings();
  const [browse, setBrowse] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);
  const [editDay, setEditDay] = useState<number | null>(null);
  const { data, reload } = useQuery(async () => {
    const [active, routines, history, plan, kg, prs, goals] = await Promise.all([getActiveWorkout(), listRoutines(), listWorkouts(30), getPlan(), latestValue('weight'), allPRs(), goalsWithProgress()]);
    return { active, routines, history, plan, kg, prs, goals };
  });

  const start = async (routineIds: string | string[] = []) => {
    try {
      await startWorkout(routineIds);
      haptic.success();
      router.push('/workout/active');
    } catch (e) { haptic.error(); Alert.alert('Could not start', String(e)); }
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
          {/* the big CTA only when today is a training day still to do; rest day / already trained: a quiet option */}
          {todays.length > 0 && !doneToday
            ? <Btn title="Start workout" icon="play" onPress={() => start(todays.map((p) => p.routine_id))} />
            : <Btn small kind="secondary" icon="play" title={todays.length ? 'Train again' : 'Start empty workout'} onPress={() => start(todays.map((p) => p.routine_id))} />}
        </Card>
      )}

      {/* compact week plan: one row of day chips */}
      <CardSection title="Weekly plan" icon="calendar-outline" right={<Row gap={10}><T v="small">{weekDone}/{goals.weeklyGym} this week</T><ReminderBell kind="workout" size={18} /></Row>}>
        <Row style={{ justifyContent: 'space-between' }} gap={4}>
          {WEEK_ORDER.map((dow) => {
            const day = data?.plan.filter((p) => p.dow === dow) ?? [];
            const isToday = dow === today;
            return (
              <Pressable key={dow} onPress={() => { haptic.select(); setEditDay(dow); }} accessibilityLabel={`${DAY_NAMES[dow]}: ${day.length ? day.map((p) => p.name).join(' + ') : 'rest'}. Tap to change`} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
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
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="small">Tap a day to assign routines.</T>
          <Pressable onPress={() => router.push('/workout/plan')} hitSlop={12} accessibilityRole="link"><T v="small" color={c.accent} style={{ fontWeight: '700' }}>Plan my week ›</T></Pressable>
        </Row>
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

      <Section title="More">
      <Card style={{ paddingVertical: 4 }}>
        <RowItem icon="create-outline" title="Log a past workout" sub="Forgot your phone? Enter the day, time, exercises, weights and reps"
          onPress={() => (data?.active ? Alert.alert('Workout in progress', 'Finish your current workout first.') : setPastOpen(true))} />
        <RowItem icon="flag-outline" title="Strength goals"
          sub={(() => {
            const goals = data?.goals ?? [];
            if (!goals.length) return 'Set steps, e.g. Chest Press 30 → 50 → 70 kg';
            const exercises = new Set(goals.map((g) => g.exercise_id)).size;
            const next = goals.filter((g) => g.p.status !== 'done').sort((a, b) => b.p.pct - a.p.pct)[0];
            return `${exercises} goal${exercises === 1 ? '' : 's'}${next ? ` · ${next.name} ${Math.round(next.p.pct * 100)}%` : ' · all reached'}`;
          })()}
          onPress={() => router.push('/workout/goals')} />
        <RowItem icon="trophy-outline" color={c.warn} title="Personal records"
          sub={data?.prs.length ? `${data.prs.length} exercise${data.prs.length === 1 ? '' : 's'} · best set and est. max` : 'Your best set for every exercise'}
          onPress={() => router.push('/workout/records')} />
        <RowItem icon="stats-chart-outline" color={c.good} title="Ratings" sub="How each day, week and month went" onPress={() => router.push('/workout/ratings')} />
        <RowItem icon="body-outline" color={c.danger} title="Muscle map" sub="What you've trained, and what to focus on" onPress={() => router.push('/workout/muscles')} />
        <RowItem icon="search" title="Exercise library" sub="History, records and strength trend per exercise" onPress={() => setBrowse(true)} last />
      </Card>
      </Section>

      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3">History</T>
        {(data?.history.length ?? 0) > 3 && <Pressable onPress={() => router.push('/workout/history')} hitSlop={12} accessibilityRole="link"><T v="small" color={c.accent}>See all ›</T></Pressable>}
      </Row>
      {data?.history.length === 0 && <Card><T v="muted">Finished workouts appear here.</T></Card>}
      {data?.history.slice(0, 3).map((w) => <WorkoutRow key={w.id} w={w} kg={data.kg} />)}

      <PastWorkoutSheet visible={pastOpen} routines={data?.routines ?? []} onClose={() => setPastOpen(false)} />
      <ExercisePicker visible={browse} onClose={() => setBrowse(false)} onPick={(e) => { setBrowse(false); router.push({ pathname: '/workout/exercise', params: { id: e.id } }); }} />
      <PlanDayEditor dow={editDay} selected={data?.plan.filter((p) => p.dow === editDay).map((p) => p.routine_id) ?? []}
        onClose={(changed) => { setEditDay(null); if (changed) { reload(); rescheduleNotifications(); } }} />
    </Screen>
  );
}
