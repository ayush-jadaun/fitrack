import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { deleteRoutine, getRoutine, routineExercises, saveRoutine } from '@/database/repositories/workouts';
import { ExercisePicker } from '@/components/ExercisePicker';
import { useColors } from '@/components/theme';
import { Btn, Card, Icon, Input, Row, Screen, T } from '@/components/ui';
import { num } from '@/utils/units';

type Line = { exercise_id: string; name: string; target_sets: string; target_reps: string; rest_s: string };

export default function RoutineEditor() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<Line[]>([]);
  const [picker, setPicker] = useState(false);

  useEffect(() => {
    if (!id) return;
    getRoutine(id).then((r) => { setName(r?.name ?? ''); setNotes(r?.notes ?? ''); });
    routineExercises(id).then((xs) => setItems(xs.map((x) => ({
      exercise_id: x.exercise_id, name: x.name, target_sets: `${x.target_sets}`, target_reps: `${x.target_reps}`, rest_s: `${x.rest_s}`,
    }))));
  }, [id]);

  const set = (i: number, p: Partial<Line>) => setItems(items.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    setItems(next);
  };

  async function save() {
    if (!name.trim()) return Alert.alert('Give the routine a name');
    await saveRoutine({
      id, name: name.trim(), notes,
      items: items.map((x) => ({
        exercise_id: x.exercise_id,
        target_sets: Math.max(1, Math.round(num(x.target_sets) ?? 3)),
        target_reps: Math.max(1, Math.round(num(x.target_reps) ?? 10)),
        rest_s: Math.max(0, Math.round(num(x.rest_s) ?? 90)),
      })),
    });
    router.back();
  }

  return (
    <Screen>
      <Card>
        <Input label="Routine name" value={name} onChangeText={setName} placeholder="e.g. Chest, Legs, Push Day" />
        <Input label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional" multiline />
      </Card>
      {items.length === 0 && <T v="muted" style={{ textAlign: 'center' }}>Add the exercises for this routine. Set target sets, reps and rest for each.</T>}
      {items.map((x, i) => (
        <Card key={`${x.exercise_id}-${i}`} style={{ gap: 8 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="h3" style={{ flex: 1 }}>{i + 1}. {x.name}</T>
            <Pressable hitSlop={8} onPress={() => move(i, -1)}><Icon name="chevron-up" color={c.muted} /></Pressable>
            <Pressable hitSlop={8} onPress={() => move(i, 1)}><Icon name="chevron-down" color={c.muted} /></Pressable>
            <Pressable hitSlop={8} onPress={() => setItems(items.filter((_, k) => k !== i))}><Icon name="close" color={c.danger} /></Pressable>
          </Row>
          <Row>
            <Input label="Sets" keyboardType="number-pad" value={x.target_sets} onChangeText={(v) => set(i, { target_sets: v })} />
            <Input label="Reps" keyboardType="number-pad" value={x.target_reps} onChangeText={(v) => set(i, { target_reps: v })} />
            <Input label="Rest (s)" keyboardType="number-pad" value={x.rest_s} onChangeText={(v) => set(i, { rest_s: v })} />
          </Row>
        </Card>
      ))}
      <Btn title="Add exercise" icon="add-circle-outline" kind="secondary" onPress={() => setPicker(true)} />
      <Btn title="Save routine" icon="checkmark" onPress={save} />
      {id && <Btn title="Delete routine" icon="trash-outline" kind="ghost" onPress={() => Alert.alert('Delete routine?', 'Past workouts are kept.', [
        { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteRoutine(id); router.back(); } },
      ])} />}
      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={(e) => {
        setPicker(false);
        setItems([...items, { exercise_id: e.id, name: e.name, target_sets: '3', target_reps: '10', rest_s: '90' }]);
      }} />
    </Screen>
  );
}
