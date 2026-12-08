import { useEffect, useState } from 'react';
import { Dimensions, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addGoal } from '@/database/repositories/workouts';
import { useSettings } from '@/hooks/useSettings';
import { num, weightIn } from '@/utils/units';
import { useColors } from './theme';
import { Row, T } from './ui';
import { Alert } from './Dialog';
import { Sheet } from './nm/sheet';
import { Input } from './nm/input';
import { Tag } from './nm/tag';
import { Button } from './nm/button';

const PRESETS = [{ label: 'None', days: 0 }, { label: '4 wk', days: 28 }, { label: '8 wk', days: 56 }, { label: '3 mo', days: 91 }, { label: '6 mo', days: 182 }];
const UNITS = { days: 1, weeks: 7, months: 30.4 } as const;
type Unit = keyof typeof UNITS;
type Step = { w: string; days: number; custom: boolean; n: string; unit: Unit };
const REPS = [1, 5, 8, 10, 12];

const stepDays = (s: Step) => (s.custom ? Math.round((num(s.n) ?? 0) * UNITS[s.unit]) : s.days);
/** Next suggested weight: keep the same jump as the last two steps, else +20 % rounded to 5. */
function suggest(prev: number[]) {
  if (prev.length >= 2) return prev[prev.length - 1] + (prev[prev.length - 1] - prev[prev.length - 2]);
  if (prev.length === 1) return Math.round((prev[0] * 1.2) / 5) * 5 || prev[0] + 5;
  return 0;
}

/**
 * Add one or more steps to an exercise's goal ladder ("30 → 50 → 70"). Every step can have its own deadline:
 * a quick pick or a custom number of days / weeks / months.
 */
export function GoalSheet({ exercise, reps: fixedReps, existing, onClose }: {
  exercise: { id: string; name: string } | null; reps?: number; existing: number[]; onClose: (saved: boolean) => void;
}) {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const [reps, setReps] = useState(fixedReps ?? 1);
  const [steps, setSteps] = useState<Step[]>([]);
  const [open, setOpen] = useState<number | null>(null); // which step's deadline picker is open

  useEffect(() => {
    if (!exercise) return;
    const first = suggest(existing);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the form each time the sheet opens
    setReps(fixedReps ?? 1);
    setSteps([{ w: first ? `${first}` : '', days: 56, custom: false, n: '10', unit: 'weeks' }]);
    setOpen(null);
  }, [exercise?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (i: number, p: Partial<Step>) => setSteps(steps.map((s, k) => (k === i ? { ...s, ...p } : s)));
  const addStep = () => {
    const ws = [...existing, ...steps.map((s) => num(s.w) ?? 0).filter((x) => x > 0)];
    const last = steps[steps.length - 1];
    setSteps([...steps, { w: `${suggest(ws) || ''}`, days: last ? Math.min(182, stepDays(last) + 28) : 56, custom: false, n: '10', unit: 'weeks' }]);
  };
  const dlLabel = (s: Step) => {
    const d = stepDays(s);
    if (!d) return 'No deadline';
    return `By ${new Date(+new Date() + d * 86_400_000).toLocaleDateString([], { day: 'numeric', month: 'short', year: d > 300 ? 'numeric' : undefined })}`;
  };

  async function save() {
    const valid = steps.filter((s) => (num(s.w) ?? 0) > 0);
    if (!valid.length || !exercise) return Alert.alert('Add a weight', `Enter at least one target, in ${units.weight}.`);
    for (const s of valid) {
      const d = stepDays(s);
      await addGoal({ exercise_id: exercise.id, target_kg: weightIn(num(s.w)!, units), reps, deadline: d ? Date.now() + d * 86_400_000 : null });
    }
    onClose(true);
  }

  return (
    <Sheet visible={!!exercise} onClose={() => onClose(false)} title={exercise?.name ?? ''} height={Math.round(Dimensions.get('window').height * 0.8)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        {fixedReps == null && (
          <View style={{ gap: 8 }}>
            <T v="small">EACH STEP: THE WEIGHT FOR AT LEAST</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {REPS.map((r) => <Tag key={r} label={r === 1 ? '1 rep' : `${r} reps`} selected={reps === r} onPress={() => setReps(r)} />)}
            </Row>
          </View>
        )}
        {steps.map((s, i) => (
          <View key={i} style={{ gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.bg }}>
            <Row gap={10}>
              <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: `${c.accent}26`, alignItems: 'center', justifyContent: 'center' }}>
                <T v="small" color={c.accent} style={{ fontWeight: '800' }}>{existing.length + i + 1}</T>
              </View>
              <View style={{ flex: 1 }}>
                <Input size="sm" value={s.w} onChangeText={(v) => set(i, { w: v })} keyboardType="decimal-pad" suffixText={units.weight} placeholder="30" selectTextOnFocus />
              </View>
              {steps.length > 1 && (
                <Pressable hitSlop={10} onPress={() => setSteps(steps.filter((_, k) => k !== i))} accessibilityLabel={`Remove step ${i + 1}`}>
                  <Ionicons name="close" size={20} color={c.muted} />
                </Pressable>
              )}
            </Row>
            <Pressable onPress={() => setOpen(open === i ? null : i)} hitSlop={6}>
              <Row gap={6}>
                <Ionicons name="calendar-outline" size={15} color={stepDays(s) ? c.accent : c.muted} />
                <T v="small" color={stepDays(s) ? c.text : c.muted}>{dlLabel(s)}</T>
                <Ionicons name={open === i ? 'chevron-up' : 'chevron-down'} size={14} color={c.muted} />
              </Row>
            </Pressable>
            {open === i && (
              <View style={{ gap: 8 }}>
                <Row gap={6} style={{ flexWrap: 'wrap' }}>
                  {PRESETS.map((p) => <Tag key={p.days} label={p.label} selected={!s.custom && s.days === p.days} onPress={() => set(i, { days: p.days, custom: false })} />)}
                  <Tag label="Custom" selected={s.custom} onPress={() => set(i, { custom: true })} />
                </Row>
                {s.custom && (
                  <Row gap={8}>
                    <View style={{ width: 90 }}><Input size="sm" value={s.n} onChangeText={(v) => set(i, { n: v })} keyboardType="number-pad" selectTextOnFocus /></View>
                    {(Object.keys(UNITS) as Unit[]).map((u) => <Tag key={u} label={u} selected={s.unit === u} onPress={() => set(i, { unit: u })} />)}
                  </Row>
                )}
              </View>
            )}
          </View>
        ))}
        <Button variant="outline" fullWidth onPress={addStep} iconLeft={<Ionicons name="add" size={18} color={c.text} />}>Add another step</Button>
        <Button size="lg" fullWidth onPress={save} iconLeft={<Ionicons name="flag" size={18} color={c.accentText} />}>
          {steps.length > 1 ? `Save ${steps.length} steps` : 'Save goal'}
        </Button>
      </ScrollView>
    </Sheet>
  );
}
