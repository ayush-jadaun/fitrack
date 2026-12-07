import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import {
  addExerciseToWorkout, addSet, deleteSet, deleteWorkout, finishWorkout, getActiveWorkout, previousSets,
  removeWorkoutExercise, setWorkoutMeta, updateSet, workoutDetail, type SetType, type WExercise, type WSet,
} from '@/database/repositories/workouts';
import { ExercisePicker } from '@/components/ExercisePicker';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Card, Icon, Input, Row, Screen, T } from '@/components/ui';
import { fmtDuration, num, round, weightIn, weightOut } from '@/utils/units';

const TYPES: SetType[] = ['working', 'warmup', 'drop', 'failure'];
const TYPE_LABEL: Record<SetType, string> = { working: '', warmup: 'W', drop: 'D', failure: 'F' };

type Detail = NonNullable<Awaited<ReturnType<typeof workoutDetail>>>;

// column widths shared by the header and every set row so they line up like a table (Hevy pattern)
const COL = { set: 34, prev: 74, check: 44 };

function SetRow({ s, idx, prev, onDone, onChanged }: { s: WSet; idx: number; prev?: WSet; onDone: (s: WSet) => void; onChanged: () => void }) {
  const c = useColors();
  const units = useSettings((x) => x.units);
  const [w, setW] = useState(s.weight_kg ? `${round(weightOut(s.weight_kg, units), 2)}` : '');
  const [r, setR] = useState(s.reps ? `${s.reps}` : '');
  const done = !!s.completed;
  const persist = () => updateSet(s.id, { weight_kg: weightIn(num(w) ?? 0, units), reps: Math.round(num(r) ?? 0) });
  const typeCol = { working: c.text, warmup: c.warn, drop: c.protein, failure: c.danger }[s.set_type];

  return (
    <Row gap={8} style={{ paddingVertical: 5, paddingHorizontal: 6, marginHorizontal: -6, borderRadius: 10, backgroundColor: done ? `${c.good}22` : 'transparent' }}>
      <Pressable
        onPress={() => updateSet(s.id, { set_type: TYPES[(TYPES.indexOf(s.set_type) + 1) % TYPES.length] }).then(onChanged)}
        onLongPress={() => Alert.alert('Delete set?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteSet(s).then(onChanged) }])}
        style={{ width: 34, height: 34, borderRadius: 8, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}
        accessibilityLabel={`Set ${idx}, ${s.set_type}. Tap to change type, hold to delete`}
      >
        <T v="h3" color={typeCol}>{TYPE_LABEL[s.set_type] || idx}</T>
      </Pressable>
      {/* last session's set at the same position: tap to copy it in */}
      <Pressable style={{ width: COL.prev }} disabled={!prev} onPress={() => {
        if (!prev) return;
        setW(`${round(weightOut(prev.weight_kg, units), 2)}`); setR(`${prev.reps}`);
        updateSet(s.id, { weight_kg: prev.weight_kg, reps: prev.reps });
      }}>
        <T v="small" color={c.muted} style={{ textAlign: 'center' }}>{prev ? `${round(weightOut(prev.weight_kg, units), 1)}×${prev.reps}` : '—'}</T>
      </Pressable>
      <TextInput value={w} onChangeText={setW} onEndEditing={persist} keyboardType="decimal-pad" placeholder={units.weight} placeholderTextColor={c.muted} selectTextOnFocus
        style={{ flex: 1, backgroundColor: c.surface, color: c.text, borderRadius: 8, padding: 8, fontSize: 17, textAlign: 'center', fontWeight: '600' }} />
      <TextInput value={r} onChangeText={setR} onEndEditing={persist} keyboardType="number-pad" placeholder="reps" placeholderTextColor={c.muted} selectTextOnFocus
        style={{ flex: 1, backgroundColor: c.surface, color: c.text, borderRadius: 8, padding: 8, fontSize: 17, textAlign: 'center', fontWeight: '600' }} />
      <Pressable
        onPress={async () => {
          await updateSet(s.id, { weight_kg: weightIn(num(w) ?? 0, units), reps: Math.round(num(r) ?? 0), completed: done ? 0 : 1 });
          if (!done) onDone(s);
          onChanged();
        }}
        style={{ width: 44, height: 34, borderRadius: 8, backgroundColor: done ? c.good : c.surface2, alignItems: 'center', justifyContent: 'center' }}
        accessibilityLabel={done ? 'Mark set not done' : 'Complete set'}
      >
        <Icon name="checkmark" size={20} color={done ? '#000' : c.muted} />
      </Pressable>
    </Row>
  );
}

function ExerciseBlock({ ex, onChanged, onRest }: { ex: WExercise; onChanged: () => void; onRest: (s: number) => void }) {
  const c = useColors();
  const units = useSettings((x) => x.units);
  const [prev, setPrev] = useState<WSet[]>([]);
  useEffect(() => { getActiveWorkout().then((w) => previousSets(ex.exercise_id, w?.id).then(setPrev)); }, [ex.exercise_id]);
  const prevWork = prev.filter((p) => p.set_type !== 'warmup');
  const done = ex.sets.filter((s) => s.completed).length;

  return (
    <Card style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable onPress={() => router.push({ pathname: '/workout/exercise', params: { id: ex.exercise_id } })} style={{ flex: 1 }}>
          <T v="h2" color={c.accent}>{ex.name}</T>
          <T v="small">{done}/{ex.sets.length} sets done · rest {Math.round(ex.rest_s / 60 * 10) / 10} min</T>
        </Pressable>
        <Pressable hitSlop={10} onPress={() => Alert.alert(`Remove ${ex.name}?`, 'Its sets in this workout will be deleted.', [
          { text: 'Cancel' }, { text: 'Remove', style: 'destructive', onPress: () => removeWorkoutExercise(ex.id).then(onChanged) },
        ])}><Icon name="ellipsis-horizontal" color={c.muted} /></Pressable>
      </Row>
      <Row gap={8} style={{ marginTop: 4 }}>
        <T v="small" style={{ width: COL.set, textAlign: 'center' }}>SET</T>
        <T v="small" style={{ width: COL.prev, textAlign: 'center' }}>PREVIOUS</T>
        <T v="small" style={{ flex: 1, textAlign: 'center' }}>{units.weight.toUpperCase()}</T>
        <T v="small" style={{ flex: 1, textAlign: 'center' }}>REPS</T>
        <View style={{ width: COL.check, alignItems: 'center' }}><Icon name="checkmark" size={14} color={c.muted} /></View>
      </Row>
      {ex.sets.map((s, i) => {
        const workIdx = ex.sets.slice(0, i + 1).filter((x) => x.set_type !== 'warmup').length;
        return (
          <SetRow key={s.id} s={s} idx={workIdx} prev={s.set_type === 'warmup' ? undefined : prevWork[workIdx - 1]}
            onChanged={onChanged} onDone={() => onRest(ex.rest_s)} />
        );
      })}
      <Btn small kind="secondary" icon="add" title="Add set" onPress={() => {
        const last = ex.sets[ex.sets.length - 1];
        const p = prevWork[ex.sets.length];
        addSet(ex.id, ex.sets.length + 1, last?.weight_kg ?? p?.weight_kg ?? 0, last?.reps ?? p?.reps ?? 10, 'working').then(onChanged);
      }} />
    </Card>
  );
}

export default function ActiveWorkout() {
  const c = useColors();
  const units = useSettings((x) => x.units);
  const [w, setW] = useState<Detail | null>(null);
  const [picker, setPicker] = useState(false);
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const restNotif = useRef<string | null>(null);
  const [, tick] = useState(0);

  const load = useCallback(async () => {
    const a = await getActiveWorkout();
    if (!a) return router.replace('/workout');
    setW(await workoutDetail(a.id));
  }, []);
  useEffect(() => { load(); const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [load]);

  const cancelRestNotif = () => {
    if (restNotif.current) Notifications.cancelScheduledNotificationAsync(restNotif.current).catch(() => {});
    restNotif.current = null;
  };
  const startRest = async (s: number) => {
    cancelRestNotif();
    setRestEnd(Date.now() + s * 1000);
    try {
      if ((await Notifications.getPermissionsAsync()).granted) {
        restNotif.current = await Notifications.scheduleNotificationAsync({
          content: { title: 'Rest over', body: 'Next set. Go.' },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: s },
        });
      }
    } catch { /* timer still works in-app */ }
  };
  const restLeft = restEnd ? Math.max(0, Math.round((restEnd - Date.now()) / 1000)) : 0;
  useEffect(() => { if (restEnd && restLeft === 0) setRestEnd(null); }, [restEnd, restLeft]);

  if (!w) return <Screen><T v="muted">Loading…</T></Screen>;
  const done = w.exercises.flatMap((e) => e.sets).filter((s) => s.completed);
  const vol = done.filter((s) => s.set_type !== 'warmup').reduce((a, s) => a + s.weight_kg * s.reps, 0);

  const finish = () => Alert.alert('Finish workout?', 'Unchecked sets will be removed.', [
    { text: 'Cancel' },
    { text: 'Finish', onPress: async () => {
      cancelRestNotif();
      const kept = await finishWorkout(w.id);
      if (!kept) { await deleteWorkout(w.id); router.replace('/workout'); return; }
      router.replace(`/workout/${w.id}`);
    } },
  ]);
  const discard = () => Alert.alert('Discard workout?', 'All sets from this session will be deleted.', [
    { text: 'Keep' }, { text: 'Discard', style: 'destructive', onPress: async () => { cancelRestNotif(); await deleteWorkout(w.id); router.replace('/workout'); } },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen>
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <T v="big">{fmtDuration((Date.now() - w.start_time) / 1000)}</T>
            <T v="small">{done.length} SETS · {Math.round(weightOut(vol, units))} {units.weight.toUpperCase()} VOLUME</T>
          </View>
          <Btn title="Finish" icon="flag" onPress={finish} small />
        </Row>
        <Input value={w.name} onChangeText={(name) => setW({ ...w, name })} onEndEditing={() => setWorkoutMeta(w.id, { name: w.name })} />
        {w.exercises.map((ex) => <ExerciseBlock key={ex.id} ex={ex} onChanged={load} onRest={startRest} />)}
        <Btn title="Add exercise" icon="add-circle-outline" kind="secondary" onPress={() => setPicker(true)} />
        <Input placeholder="Workout notes" multiline value={w.notes ?? ''} onChangeText={(notes) => setW({ ...w, notes })} onEndEditing={() => setWorkoutMeta(w.id, { notes: w.notes ?? '' })} />
        <Btn title="Discard workout" icon="trash-outline" kind="ghost" onPress={discard} />
        <T v="small">Tap a set number to change type (W warm-up, D drop, F failure). Hold to delete.</T>
      </Screen>

      {restEnd && (
        <Row style={{ position: 'absolute', left: 12, right: 12, bottom: 20, backgroundColor: c.surface2, borderRadius: 14, padding: 12, justifyContent: 'space-between' }}>
          <Row gap={8}><Icon name="timer-outline" color={c.accent} /><T v="h2">Rest {fmtDuration(restLeft)}</T></Row>
          <Row gap={6}>
            <Btn small kind="secondary" title="+15s" onPress={() => startRest(restLeft + 15)} />
            <Btn small kind="ghost" title="Skip" onPress={() => { cancelRestNotif(); setRestEnd(null); }} />
          </Row>
        </Row>
      )}
      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={async (e) => { setPicker(false); await addExerciseToWorkout(w.id, e.id); load(); }} />
    </View>
  );
}
