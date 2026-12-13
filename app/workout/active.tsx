import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, TextInput, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import {
  addExerciseToWorkout, addSet, deleteSet, deleteWorkout, finishWorkout, getActiveWorkout, previousSets, removeWorkoutExercise, repTarget,
  restoreSet, restoreWorkoutExercise, setExerciseRest, setWorkoutMeta, workoutCalories, updateSet, workoutDetail, type SetType, type WExercise, type WSet,
} from '@/database/repositories/workouts';
import { ExercisePicker } from '@/components/ExercisePicker';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { latestValue } from '@/database/repositories/body';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Card, Icon, Press, Row, T, Loading, Info } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { Button } from '@/components/nm/button';
import { Input } from '@/components/nm/input';
import { Textarea } from '@/components/nm/textarea';
import { Badge } from '@/components/nm/badge';
import { EmptyState } from '@/components/nm/empty-state';
import { ActionSheet } from '@/components/nm/action-sheet';
import { fmtDuration, num, round, weightIn, weightOut } from '@/utils/units';
import { overloadHint, type Hint } from '@/features/workouts/overload';
import { endLive, startLive } from '@/services/live';
import { getShared, setShared } from '../../modules/kaizen-bridge';

const TYPES: SetType[] = ['working', 'warmup', 'drop', 'failure'];
const TYPE_LABEL: Record<SetType, string> = { working: '', warmup: 'W', drop: 'D', failure: 'F' };

type Detail = NonNullable<Awaited<ReturnType<typeof workoutDetail>>>;

// column widths shared by the header and every set row so they line up like a table (Hevy pattern)
const COL = { set: 34, prev: 74, check: 44 };

function SetRow({ s, idx, prev, bw, onDone, onChanged }: { s: WSet; idx: number; prev?: WSet; bw: boolean; onDone: (s: WSet) => void; onChanged: () => void }) {
  const c = useColors();
  const units = useSettings((x) => x.units);
  const [w, setW] = useState(s.weight_kg ? `${round(weightOut(s.weight_kg, units), 2)}` : '');
  const [r, setR] = useState(s.reps ? `${s.reps}` : '');
  const done = !!s.completed;
  const field = { flex: 1, backgroundColor: c.bg, borderWidth: 1, borderColor: done ? c.good : c.border, color: c.text, borderRadius: 10, paddingVertical: 8, fontSize: 17, textAlign: 'center', fontWeight: '700' } as const;
  const persist = () => updateSet(s.id, { weight_kg: weightIn(num(w) ?? 0, units), reps: Math.round(num(r) ?? 0) });
  const typeCol = { working: c.text, warmup: c.warn, drop: c.protein, failure: c.danger }[s.set_type];

  return (
    <Row gap={8} style={{ paddingVertical: 5, paddingHorizontal: 6, marginHorizontal: -6, borderRadius: 10, backgroundColor: done ? `${c.good}22` : 'transparent' }}>
      <Pressable
        onPress={() => { haptic.select(); updateSet(s.id, { set_type: TYPES[(TYPES.indexOf(s.set_type) + 1) % TYPES.length] }).then(onChanged); }}
        onLongPress={async () => {
          haptic.heavy();
          await deleteSet(s); onChanged();
          toast(`Set ${idx} deleted`, async () => { await restoreSet(s); onChanged(); });
        }}
        style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}
        accessibilityLabel={`Set ${idx}, ${s.set_type}. Tap to change type, hold to delete`}
      >
        <T v="h3" color={typeCol}>{TYPE_LABEL[s.set_type] || idx}</T>
      </Pressable>
      {/* last session's set at the same position: tap to copy it in */}
      <Pressable style={{ width: COL.prev }} disabled={!prev} onPress={() => {
        if (!prev) return;
        haptic.select();
        updateSet(s.id, { weight_kg: prev.weight_kg, reps: prev.reps }).then(onChanged);
      }}>
        <T v="small" color={c.muted} style={{ textAlign: 'center' }}>{prev ? `${round(weightOut(prev.weight_kg, units), 1)}×${prev.reps}` : '—'}</T>
      </Pressable>
      <TextInput value={w} onChangeText={setW} onEndEditing={persist} keyboardType="decimal-pad" placeholder={bw ? 'BW' : units.weight} placeholderTextColor={c.muted} selectTextOnFocus
        style={field} />
      <TextInput value={r} onChangeText={setR} onEndEditing={persist} keyboardType="number-pad" placeholder="reps" placeholderTextColor={c.muted} selectTextOnFocus
        style={field} />
      <Press
        haptics={false}
        scaleTo={0.9}
        onPress={async () => {
          await updateSet(s.id, { weight_kg: weightIn(num(w) ?? 0, units), reps: Math.round(num(r) ?? 0), completed: done ? 0 : 1 });
          if (done) haptic.tap(); else haptic.success();
          if (!done) onDone(s);
          onChanged();
        }}
        style={{ width: 44, height: 36, borderRadius: 10, backgroundColor: done ? c.good : c.surface2, alignItems: 'center', justifyContent: 'center' }}
        accessibilityLabel={done ? 'Mark set not done' : 'Complete set'}
      >
        <Animated.View key={done ? 'on' : 'off'} entering={done ? ZoomIn.springify().damping(12) : undefined}>
          <Icon name="checkmark" size={20} color={done ? '#000' : c.muted} />
        </Animated.View>
      </Press>
    </Row>
  );
}

/** "Last 60 kg × 8 → try 62.5 kg × 8": tap to put it into every set not done yet. */
function HintChip({ hint, onApply }: { hint: Hint; onApply: () => void }) {
  const c = useColors();
  return (
    <Press onPress={onApply} accessibilityLabel={`${hint.label}. Tap to fill your sets`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: `${c.accent}1A`, borderWidth: 1, borderColor: `${c.accent}55` }}>
      <Icon name="trending-up" size={14} color={c.accent} />
      <T v="small" color={c.accent}>{hint.label}</T>
    </Press>
  );
}

function ExerciseBlock({ ex, wid, onChanged, onRest, past }: { ex: WExercise; wid: string; onChanged: () => void; onRest: (s: number) => void; past: boolean }) {
  const c = useColors();
  const units = useSettings((x) => x.units);
  const [prev, setPrev] = useState<WSet[]>([]);
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    previousSets(ex.exercise_id, wid).then(setPrev);
    repTarget(ex.exercise_id).then(setTop);
  }, [ex.exercise_id, wid]);
  const prevWork = useMemo(() => prev.filter((p) => p.set_type !== 'warmup'), [prev]);
  const bw = ex.equipment === 'Bodyweight';
  const hint = useMemo(
    () => overloadHint(prevWork.filter((p) => p.set_type === 'working'), { equipment: ex.equipment, unit: units.weight, topReps: top }),
    [prevWork, ex.equipment, units.weight, top],
  );
  const done = ex.sets.filter((s) => s.completed).length;
  const [menu, setMenu] = useState(false);

  const applyHint = async () => {
    if (!hint) return;
    const open = ex.sets.filter((s) => !s.completed && s.set_type === 'working');
    for (const s of open) await updateSet(s.id, { weight_kg: hint.kg, reps: hint.reps });
    onChanged();
  };
  const remove = async () => {
    setMenu(false);
    haptic.heavy();
    await removeWorkoutExercise(ex.id); onChanged();
    toast(`Removed ${ex.name}`, async () => { await restoreWorkoutExercise(wid, ex); onChanged(); });
  };

  return (
    <Card style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable onPress={() => router.push({ pathname: '/workout/exercise', params: { id: ex.exercise_id } })} style={{ flex: 1 }}>
          <T v="h2" color={c.accent}>{ex.name}</T>
          <T v="small">{past ? `${ex.sets.length} set${ex.sets.length === 1 ? '' : 's'}` : `${done}/${ex.sets.length} sets done · rest ${ex.rest_s < 120 ? `${ex.rest_s} s` : `${ex.rest_s / 60} min`}`}</T>
        </Pressable>
        <Button variant="ghost" size="sm" iconOnly accessibilityLabel={`${ex.name} options`} onPress={() => setMenu(true)}
          iconLeft={<Icon name="ellipsis-horizontal" color={c.muted} />} />
      </Row>
      {hint && <HintChip hint={hint} onApply={applyHint} />}
      <Row gap={8} style={{ marginTop: 4 }}>
        <T v="small" style={{ width: COL.set, textAlign: 'center' }}>SET</T>
        <T v="small" style={{ width: COL.prev, textAlign: 'center' }}>PREVIOUS</T>
        <T v="small" style={{ flex: 1, textAlign: 'center' }}>{bw ? `+${units.weight.toUpperCase()}` : units.weight.toUpperCase()}</T>
        <T v="small" style={{ flex: 1, textAlign: 'center' }}>REPS</T>
        <View style={{ width: COL.check, alignItems: 'center' }}><Icon name="checkmark" size={14} color={c.muted} /></View>
      </Row>
      {ex.sets.map((s, i) => {
        const workIdx = ex.sets.slice(0, i + 1).filter((x) => x.set_type !== 'warmup').length;
        return (
          // keyed on the stored values too: a hint or "previous" tap rewrites them, and the inputs follow
          <SetRow key={`${s.id}:${s.weight_kg}:${s.reps}`} s={s} idx={workIdx} bw={bw} prev={s.set_type === 'warmup' ? undefined : prevWork[workIdx - 1]}
            onChanged={onChanged} onDone={() => !past && onRest(ex.rest_s)} />
        );
      })}
      {bw && <T v="small">Bodyweight: only enter extra weight you held.</T>}
      <Button variant="outline" size="sm" fullWidth iconLeft={<Icon name="add" size={16} />} onPress={() => {
        haptic.tap();
        const last = ex.sets[ex.sets.length - 1];
        const p = prevWork[ex.sets.length];
        addSet(ex.id, ex.sets.length + 1, last?.weight_kg ?? p?.weight_kg ?? 0, last?.reps ?? p?.reps ?? 10, 'working').then(onChanged);
      }}>Add set</Button>
      <ActionSheet isOpen={menu} onClose={() => setMenu(false)} title={ex.name} actions={[
        { label: 'Exercise progress', icon: <Icon name="trending-up" size={18} />, onPress: () => { setMenu(false); router.push({ pathname: '/workout/exercise', params: { id: ex.exercise_id } }); } },
        ...[60, 90, 120, 180].map((r) => ({
          label: `Rest ${r < 120 ? `${r} s` : `${r / 60} min`}${ex.rest_s === r ? '  ✓' : ''}`,
          icon: <Icon name="timer-outline" size={18} />,
          onPress: () => { setMenu(false); setExerciseRest(ex.id, r).then(onChanged); },
        })),
        { label: 'Remove from workout', variant: 'destructive', description: 'You can undo for a few seconds', icon: <Icon name="trash-outline" size={18} color={c.danger} />,
          onPress: remove },
      ]} />
    </Card>
  );
}

export default function ActiveWorkout() {
  const c = useColors();
  const [w, setW] = useState<Detail | null>(null);
  const [kg, setKg] = useState<number | null>(null);
  const [picker, setPicker] = useState(false);
  const [menu, setMenu] = useState(false);
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState(0);
  const restNotif = useRef<string | null>(null);
  const [, tick] = useState(0);

  const load = useCallback(async () => {
    const a = await getActiveWorkout();
    if (!a) return router.replace('/workout');
    setW(await workoutDetail(a.id));
    setKg(await latestValue('weight'));
  }, []);
  useEffect(() => { load(); const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [load]);

  const cancelRestNotif = () => {
    if (restNotif.current) Notifications.cancelScheduledNotificationAsync(restNotif.current).catch(() => {});
    restNotif.current = null;
  };
  const restStarted = useRef(0);
  const endRest = () => { cancelRestNotif(); setRestEnd(null); endLive('rest'); };
  const startRest = async (s: number, extend = false) => {
    cancelRestNotif();
    const t = Date.now();
    restStarted.current = t;
    setRestEnd(t + s * 1000);
    setRestTotal(s);
    // lock screen / Dynamic Island countdown; Siri's "Start rest timer" reuses the last rest length
    startLive('rest', { title: 'Rest', subtitle: 'Next set when it hits zero', start: t, end: t + s * 1000, countsDown: true, icon: 'timer' });
    setShared('rest.end', t + s * 1000);
    if (!extend) setShared('rest.last', s);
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
  useEffect(() => { if (restEnd && restLeft === 0) { setRestEnd(null); endLive('rest'); } }, [restEnd, restLeft]);
  // "Skip" on the Live Activity (SkipRestIntent) leaves a timestamp in the App Group
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && Number(getShared('rest.skipped') ?? 0) > restStarted.current) { cancelRestNotif(); setRestEnd(null); }
    });
    return () => sub.remove();
  }, []);

  if (!w) return <Loading />;
  const done = w.exercises.flatMap((e) => e.sets).filter((s) => s.completed);
  const kcal = Math.round(workoutCalories(w.start_time, w.end_time, kg));

  const past = w.end_time != null;
  const finish = () => Alert.alert(past ? 'Save workout?' : 'Finish workout?', past ? 'Every set with reps is saved.' : 'Unchecked sets will be removed.', [
    { text: 'Cancel' },
    { text: past ? 'Save' : 'Finish', onPress: async () => {
      endRest();
      const kept = await finishWorkout(w.id);
      if (!kept) { await deleteWorkout(w.id); router.replace('/workout'); return; }
      haptic.success();
      router.replace({ pathname: '/workout/done', params: { id: w.id } });
    } },
  ]);
  // a whole session can't be cheaply restored, so this one keeps its confirm
  const discard = () => Alert.alert('Discard workout?', 'All sets from this session will be deleted.', [
    { text: 'Keep' }, { text: 'Discard', style: 'destructive', onPress: async () => { haptic.heavy(); endRest(); await deleteWorkout(w.id); router.replace('/workout'); } },
  ]);

  const footer = restEnd ? (
    <View style={{ flex: 1, gap: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Icon name="timer-outline" color={c.accent} /><T v="h2">Rest {fmtDuration(restLeft)}</T></Row>
        <Row gap={6}>
          <Button variant="outline" size="sm" onPress={() => { haptic.select(); startRest(restLeft + 15, true); }}>+15s</Button>
          <Button variant="ghost" size="sm" onPress={() => { haptic.tap(); endRest(); }}>Skip</Button>
          {/* finishing shouldn't need a Skip first */}
          <Button variant="ghost" size="sm" iconOnly accessibilityLabel={past ? 'Save workout' : 'Finish workout'} onPress={finish}
            iconLeft={<Icon name={past ? 'checkmark' : 'flag'} size={18} color={c.accent} />} />
        </Row>
      </Row>
      <Bar value={restLeft} max={restTotal || 1} />
    </View>
  ) : (
    <View style={{ flex: 1 }}>
      <Button size="lg" fullWidth onPress={finish} iconLeft={<Icon name={past ? 'checkmark' : 'flag'} size={18} color={c.accentText} />}>
        {`${past ? 'Save' : 'Finish'} · ${done.length} set${done.length === 1 ? '' : 's'}`}
      </Button>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <FormScreen footer={footer} sticky={
        <Row style={{ justifyContent: 'space-between' }}>
          {past ? (
            <View style={{ flex: 1 }}>
              <T v="h3">{new Date(w.start_time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</T>
              <T v="small">{`Past · ${Math.round((w.end_time! - w.start_time) / 60000)} min`}</T>
            </View>
          ) : <T v="big" style={{ flex: 1 }}>{fmtDuration((Date.now() - w.start_time) / 1000)}</T>}
          <Row gap={6}>
            <Badge variant="secondary">{`~${kcal} kcal`}</Badge>
            <Info title="Logging sets" text="Every set has its own weight and reps: change them to what you actually did. The hint under an exercise suggests your next step from last session; tap it to fill the open sets. ⋯ on an exercise changes its rest time. Tap a set number to change its type (W warm-up, D drop, F failure), hold it to delete." />
            <Button variant="ghost" size="sm" iconOnly accessibilityLabel="Workout options" onPress={() => setMenu(true)}
              iconLeft={<Icon name="ellipsis-horizontal" color={c.muted} />} />
          </Row>
        </Row>
      }>
        <Input label="Workout name" value={w.name} onChangeText={(name) => setW({ ...w, name })} onEndEditing={() => setWorkoutMeta(w.id, { name: w.name })} />
        {w.exercises.length === 0 ? (
          <EmptyState icon={<Icon name="barbell-outline" size={36} color={c.accent} />} title="No exercises yet"
            description="Add your first exercise. Last session's sets and a next-step hint show up next to it."
            action={{ label: 'Add exercise', onPress: () => setPicker(true) }} />
        ) : (
          <>
            {w.exercises.map((ex) => <ExerciseBlock key={ex.id} ex={ex} wid={w.id} past={past} onChanged={load} onRest={startRest} />)}
            <Button variant="outline" size="lg" fullWidth iconLeft={<Icon name="add-circle-outline" />} onPress={() => setPicker(true)}>Add exercise</Button>
          </>
        )}
        <Textarea label="Notes" placeholder="How did it feel? Anything to change next time?" minRows={2} maxRows={6}
          value={w.notes ?? ''} onChangeText={(notes) => setW({ ...w, notes })} onEndEditing={() => setWorkoutMeta(w.id, { notes: w.notes ?? '' })} />
      </FormScreen>

      <ActionSheet isOpen={menu} onClose={() => setMenu(false)} title={w.name} actions={[
        { label: 'Add exercise', icon: <Icon name="add-circle-outline" size={18} />, onPress: () => { setMenu(false); setPicker(true); } },
        { label: 'Discard workout', variant: 'destructive', description: 'Deletes every set from this session', icon: <Icon name="trash-outline" size={18} color={c.danger} />,
          onPress: () => { setMenu(false); discard(); } },
      ]} />
      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={async (e) => { setPicker(false); haptic.tap(); await addExerciseToWorkout(w.id, e.id); load(); }} />
    </View>
  );
}
