import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { deleteRoutine, getRoutine, routineExercises, saveRoutine } from '@/database/repositories/workouts';
import { ExercisePicker } from '@/components/ExercisePicker';
import { useColors } from '@/components/theme';
import { Screen, T } from '@/components/ui';
import { Button } from '@/components/nm/button';
import { Card, CardContent, CardHeader } from '@/components/nm/card';
import { Input } from '@/components/nm/input';
import { Textarea } from '@/components/nm/textarea';
import { EmptyState } from '@/components/nm/empty-state';
import { Badge } from '@/components/nm/badge';
import { num } from '@/utils/units';

type Line = { exercise_id: string; name: string; category?: string; target_sets: string; target_reps: string; rest_s: string };

export default function RoutineEditor() {
  const c = useColors();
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
  const totalSets = items.reduce((s, x) => s + (num(x.target_sets) ?? 0), 0);

  async function save() {
    if (!name.trim()) return Alert.alert('Name your routine', 'e.g. Chest, Legs, Push Day');
    setSaving(true);
    try {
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
    } finally { setSaving(false); }
  }

  const icon = (n: keyof typeof Ionicons.glyphMap, color = c.muted) => <Ionicons name={n} size={18} color={color} />;

  return (
    <Screen>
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
            <T v="h3">Exercises</T>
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
              <CardContent style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}><Input size="sm" label="Sets" keyboardType="number-pad" value={x.target_sets} onChangeText={(v) => set(i, { target_sets: v })} selectTextOnFocus /></View>
                <View style={{ flex: 1 }}><Input size="sm" label="Reps" keyboardType="number-pad" value={x.target_reps} onChangeText={(v) => set(i, { target_reps: v })} selectTextOnFocus /></View>
                <View style={{ flex: 1 }}><Input size="sm" label="Rest" suffixText="s" keyboardType="number-pad" value={x.rest_s} onChangeText={(v) => set(i, { rest_s: v })} selectTextOnFocus /></View>
              </CardContent>
            </Card>
          ))}
          <Button variant="outline" fullWidth iconLeft={<Ionicons name="add" size={18} color={c.text} />} onPress={() => setPicker(true)}>Add exercise</Button>
        </>
      )}

      <Button size="lg" fullWidth loading={saving} iconLeft={<Ionicons name="checkmark" size={20} color={c.accentText} />} onPress={save}>Save routine</Button>
      {id && (
        <Button variant="ghost" fullWidth color={c.danger} onPress={() => Alert.alert('Delete routine?', 'Past workouts are kept.', [
          { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteRoutine(id); router.back(); } },
        ])}>Delete routine</Button>
      )}
      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={(e) => {
        setPicker(false);
        setItems([...items, { exercise_id: e.id, name: e.name, category: e.category, target_sets: '3', target_reps: '10', rest_s: '90' }]);
      }} />
    </Screen>
  );
}
