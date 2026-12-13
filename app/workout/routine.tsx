import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { deleteRoutine, getActiveWorkout, getRoutine, routineExercises, routineSets, saveRoutine, startWorkout } from '@/database/repositories/workouts';
import { useSettings } from '@/hooks/useSettings';
import { ExercisePicker } from '@/components/ExercisePicker';
import { useColors } from '@/components/theme';
import { Info, Row, T } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { haptic } from '@/components/motion';
import { Button } from '@/components/nm/button';
import { Card, CardContent, CardHeader } from '@/components/nm/card';
import { Input } from '@/components/nm/input';
import { Textarea } from '@/components/nm/textarea';
import { EmptyState } from '@/components/nm/empty-state';
import { Badge } from '@/components/nm/badge';
import { num, round, weightIn, weightOut } from '@/utils/units';

type SetLine = { w: string; r: string };
type Line = { exercise_id: string; name: string; category?: string; sets: SetLine[]; rest_s: string };

export default function RoutineEditor() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<Line[]>([]);
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!id) return;
    getRoutine(id).then((r) => { setName(r?.name ?? ''); setNotes(r?.notes ?? ''); });
    routineExercises(id).then((xs) => setItems(xs.map((x) => ({
      exercise_id: x.exercise_id, name: x.name, rest_s: `${x.rest_s}`,
      sets: routineSets(x).map((p) => ({ w: p.kg ? `${round(weightOut(p.kg, units), 2)}` : '', r: `${p.reps}` })),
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
  const totalSets = items.reduce((s, x) => s + x.sets.length, 0);
  const setRow = (i: number, k: number, p: Partial<SetLine>) => set(i, { sets: items[i].sets.map((x, j) => (j === k ? { ...x, ...p } : x)) });

  async function save(andStart = false) {
    if (!name.trim()) return haptic.error(), Alert.alert('Name your routine', 'e.g. Chest, Legs, Push Day');
    if (andStart && (await getActiveWorkout())) return Alert.alert('Workout in progress', 'Finish your current workout first.');
    setSaving(true);
    try {
      const rid = await saveRoutine({
        id, name: name.trim(), notes,
        items: items.map((x) => ({
          exercise_id: x.exercise_id,
          sets: x.sets.map((p) => ({ kg: weightIn(Math.max(0, num(p.w) ?? 0), units), reps: Math.max(1, Math.round(num(p.r) ?? 10)) })),
          rest_s: Math.max(0, Math.round(num(x.rest_s) ?? 90)),
        })),
      });
      haptic.success();
      if (andStart) { await startWorkout(rid); router.replace('/workout/active'); } else router.back();
    } finally { setSaving(false); }
  }

  const field = { flex: 1, backgroundColor: c.bg, borderWidth: 1, borderColor: c.border, color: c.text, borderRadius: 10, paddingVertical: 7, fontSize: 16, textAlign: 'center', fontWeight: '700' } as const;
  const icon = (n: keyof typeof Ionicons.glyphMap, color = c.muted) => <Ionicons name={n} size={18} color={color} />;

  return (
    <FormScreen footer={
      <View style={{ flex: 1 }}>
        <Button size="lg" fullWidth loading={saving} iconLeft={<Ionicons name="checkmark" size={20} color={c.accentText} />} onPress={() => save()}>
          {items.length ? `Save routine · ${items.length} exercise${items.length === 1 ? '' : 's'}` : 'Save routine'}
        </Button>
      </View>
    }>
      <Card variant="outline">
        <CardContent style={{ gap: 12 }}>
          <Input label="Routine name" value={name} onChangeText={setName} placeholder="e.g. Chest, Legs, Push Day" clearable onClear={() => setName('')} />
          <Textarea label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional: cues, tempo, warm-up…" minRows={2} maxRows={5} />
        </CardContent>
      </Card>

      {items.length === 0 ? (
        <EmptyState
          icon={<Ionicons name="barbell-outline" size={36} color={c.accent} />}
          title="No exercises yet"
          description="Add the exercises for this routine, then set target sets, reps and rest for each."
          action={{ label: 'Add exercise', onPress: () => setPicker(true) }}
        />
      ) : (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Row gap={6}><T v="h3">Exercises</T><Info title="Routines" text="A routine is just your starting template. Each set can have its own weight and reps (e.g. 40×12, 50×10, 60×8); leave weight empty to reuse last session's. During every workout you can still change anything to what you actually did." /></Row>
            <Badge variant="secondary">{`${items.length} exercise${items.length === 1 ? "" : "s"} · ${totalSets} set${totalSets === 1 ? "" : "s"}`}</Badge>
          </View>
          {items.map((x, i) => (
            <Card key={`${x.exercise_id}-${i}`} variant="outline">
              <CardHeader
                title={`${i + 1}. ${x.name}`}
                trailing={(
                  <View style={{ flexDirection: 'row' }}>
                    <Button variant="ghost" size="sm" iconOnly accessibilityLabel="Move up" iconLeft={icon('chevron-up')} onPress={() => move(i, -1)} disabled={i === 0} />
                    <Button variant="ghost" size="sm" iconOnly accessibilityLabel="Move down" iconLeft={icon('chevron-down')} onPress={() => move(i, 1)} disabled={i === items.length - 1} />
                    <Button variant="ghost" size="sm" iconOnly accessibilityLabel={`Remove ${x.name}`} iconLeft={icon('trash-outline', c.danger)}
                      onPress={() => setItems(items.filter((_, k) => k !== i))} />
                  </View>
                )}
              />
              <CardContent style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <T v="small" style={{ width: 34, textAlign: 'center' }}>SET</T>
                  <T v="small" style={{ flex: 1, textAlign: 'center' }}>{units.weight.toUpperCase()}</T>
                  <T v="small" style={{ flex: 1, textAlign: 'center' }}>REPS</T>
                  <View style={{ width: 36 }} />
                </View>
                {x.sets.map((p, k) => (
                  <View key={k} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}><T v="h3">{k + 1}</T></View>
                    <TextInput value={p.w} onChangeText={(v) => setRow(i, k, { w: v })} placeholder="—" placeholderTextColor={c.muted} keyboardType="decimal-pad" selectTextOnFocus style={field} />
                    <TextInput value={p.r} onChangeText={(v) => setRow(i, k, { r: v })} placeholder="10" placeholderTextColor={c.muted} keyboardType="number-pad" selectTextOnFocus style={field} />
                    <Button variant="ghost" size="sm" iconOnly accessibilityLabel={`Remove set ${k + 1}`} disabled={x.sets.length === 1}
                      iconLeft={icon('close', c.muted)} onPress={() => set(i, { sets: x.sets.filter((_, j) => j !== k) })} />
                  </View>
                ))}
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Button variant="outline" size="sm" fullWidth iconLeft={icon('add', c.text)}
                      onPress={() => set(i, { sets: [...x.sets, { ...x.sets[x.sets.length - 1] }] })}>Add set</Button>
                  </View>
                  <View style={{ width: 120 }}><Input size="sm" placeholder="90" prefix={icon('timer-outline')} suffixText="s rest" keyboardType="number-pad" value={x.rest_s} onChangeText={(v) => set(i, { rest_s: v })} selectTextOnFocus /></View>
                </View>
              </CardContent>
            </Card>
          ))}
          <Button variant="outline" fullWidth iconLeft={<Ionicons name="add" size={18} color={c.text} />} onPress={() => setPicker(true)}>Add exercise</Button>
        </>
      )}

      {id && (
        <Button variant="outline" size="lg" fullWidth onPress={() => save(true)} iconLeft={icon('play', c.text)}>Start this routine now</Button>
      )}
      {id && (
        <Button variant="ghost" fullWidth color={c.danger} onPress={() => Alert.alert('Delete routine?', 'Past workouts are kept.', [
          { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteRoutine(id); router.back(); } },
        ])}>Delete routine</Button>
      )}
      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={(e) => {
        setPicker(false);
        setItems([...items, { exercise_id: e.id, name: e.name, category: e.category, rest_s: '90', sets: [{ w: '', r: '10' }, { w: '', r: '10' }, { w: '', r: '10' }] }]);
      }} />
    </FormScreen>
  );
}
