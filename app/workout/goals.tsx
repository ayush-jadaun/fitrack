import { useState } from 'react';
import { Dimensions, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { addGoal, deleteGoal, goalsWithProgress, type Exercise } from '@/database/repositories/workouts';
import { fmtSpan } from '@/features/workouts/goals';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Card, Info, Loading, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { ExercisePicker } from '@/components/ExercisePicker';
import { Sheet } from '@/components/nm/sheet';
import { Input } from '@/components/nm/input';
import { Tag } from '@/components/nm/tag';
import { Button } from '@/components/nm/button';
import { EmptyState } from '@/components/nm/empty-state';
import { num, round, weightIn, weightOut } from '@/utils/units';

const DEADLINES = [{ label: 'No deadline', days: 0 }, { label: '4 weeks', days: 28 }, { label: '8 weeks', days: 56 }, { label: '3 months', days: 91 }, { label: '6 months', days: 182 }];
const REPS = [1, 5, 8, 10, 12];
type Draft = { exercise_id: string; name: string; target: string; reps: number; days: number };

export default function Goals() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const { data, reload } = useQuery(goalsWithProgress);
  const [picker, setPicker] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showDone, setShowDone] = useState(false);
  if (!data) return <Loading />;
  const kg = (v: number) => `${round(weightOut(v, units), 1)} ${units.weight}`;
  const active = data.filter((g) => g.p.status !== 'done').sort((a, b) => (a.deadline ?? 9e15) - (b.deadline ?? 9e15));
  const done = data.filter((g) => g.p.status === 'done').sort((a, b) => (b.p.achievedAt ?? 0) - (a.p.achievedAt ?? 0));

  async function save() {
    if (!draft) return;
    const t = num(draft.target);
    if (!t || t <= 0) return Alert.alert('Target weight', `Enter the weight you want to lift, in ${units.weight}.`);
    await addGoal({ exercise_id: draft.exercise_id, target_kg: weightIn(t, units), reps: draft.reps, deadline: draft.days ? Date.now() + draft.days * 86_400_000 : null });
    setDraft(null);
    reload();
  }
  // next rung of the ladder: ~20 % heavier, rounded to 5 (kg or lb)
  const next = (g: (typeof data)[number]) => setDraft({
    exercise_id: g.exercise_id, name: g.name, reps: g.reps, days: 56,
    target: `${Math.round((weightOut(g.target_kg, units) * 1.2) / 5) * 5 || 5}`,
  });

  const statusLine = (g: (typeof data)[number]) => {
    const p = g.p;
    if (p.status === 'done') return { icon: 'checkmark-circle' as const, color: c.good, text: `Reached ${new Date(p.achievedAt!).toLocaleDateString([], { day: 'numeric', month: 'short' })}` };
    if (p.status === 'overdue') return { icon: 'alert-circle' as const, color: c.danger, text: `Deadline passed ${fmtSpan(-p.daysLeft!)} ago` };
    const left = p.daysLeft != null ? ` · ${fmtSpan(p.daysLeft)} left` : '';
    if (p.status === 'on-track') return { icon: 'trending-up' as const, color: c.good, text: `On track · ~${fmtSpan(p.etaDays!)} to go${left}` };
    if (p.status === 'behind') return { icon: 'speedometer-outline' as const, color: c.warn, text: `Needs ~${fmtSpan(p.etaDays!)} at this pace${left}` };
    return { icon: 'time-outline' as const, color: c.muted, text: `Estimate after 2 sessions a week apart${left}` };
  };

  const GoalCard = ({ g }: { g: (typeof data)[number] }) => {
    const s = statusLine(g);
    return (
      <Card accent={g.p.status === 'done'} style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T v="h3" numberOfLines={1}>{g.name}</T>
            <T v="small">{`Goal ${kg(g.target_kg)}${g.reps > 1 ? ` × ${g.reps}` : ''}`}</T>
          </View>
          <Pressable hitSlop={10} accessibilityLabel={`Delete goal ${g.name}`} onPress={() => Alert.alert('Delete this goal?', `${g.name} · ${kg(g.target_kg)}`, [
            { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteGoal(g.id).then(reload) },
          ])}><Ionicons name="trash-outline" size={18} color={c.muted} /></Pressable>
        </Row>
        <Bar value={g.p.best} max={g.target_kg} color={g.p.status === 'done' ? c.good : c.accent} />
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="small" color={c.text}>{g.p.best ? `Best ${kg(g.p.best)}` : 'Not lifted yet'}{g.p.remaining > 0 && g.p.best ? ` · ${kg(g.p.remaining)} to go` : ''}</T>
          <T v="small">{Math.round(g.p.pct * 100)}%</T>
        </Row>
        <Row gap={6}><Ionicons name={s.icon} size={15} color={s.color} /><T v="small" color={s.color} style={{ flexShrink: 1 }}>{s.text}</T></Row>
        {g.p.status === 'done' && (
          <Button variant="outline" size="sm" fullWidth onPress={() => next(g)} iconLeft={<Ionicons name="arrow-up" size={16} color={c.text} />}>Set the next goal</Button>
        )}
      </Card>
    );
  };

  return (
    <Screen>
      {data.length === 0 ? (
        <EmptyState icon={<Ionicons name="flag-outline" size={36} color={c.accent} />} title="No goals yet"
          description="Pick an exercise and a weight to reach, e.g. Chest Press 30 kg, then 50, then 70."
          action={{ label: 'Add a goal', onPress: () => setPicker(true) }} />
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small">{`${active.length} ACTIVE · ${done.length} REACHED`}</T>
            <Info title="Strength goals" text={'Progress uses your best set with at least the goal\'s reps. The estimate draws a line through each session\'s best weight, so it needs 2+ sessions a week apart. Reaching a goal in a workout marks it done automatically.'} />
          </Row>
          {active.map((g) => <GoalCard key={g.id} g={g} />)}
          <Button size="lg" fullWidth onPress={() => setPicker(true)} iconLeft={<Ionicons name="add" size={20} color={c.accentText} />}>Add a goal</Button>
          {done.length > 0 && (
            <>
              <Pressable onPress={() => setShowDone(!showDone)} hitSlop={8}>
                <Row gap={6}><T v="h3">{`Reached (${done.length})`}</T><Ionicons name={showDone ? 'chevron-up' : 'chevron-down'} size={16} color={c.muted} /></Row>
              </Pressable>
              {showDone && done.map((g) => <GoalCard key={g.id} g={g} />)}
            </>
          )}
        </>
      )}

      <ExercisePicker visible={picker} onClose={() => setPicker(false)}
        onPick={(e: Exercise) => { setPicker(false); setDraft({ exercise_id: e.id, name: e.name, target: '', reps: 1, days: 56 }); }} />
      <Sheet visible={!!draft} onClose={() => setDraft(null)} title={draft?.name ?? 'New goal'} height={Math.round(Dimensions.get('window').height * 0.7)}>
        {draft && (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
            <Input label="Target weight" value={draft.target} onChangeText={(v) => setDraft({ ...draft, target: v })} keyboardType="decimal-pad"
              suffixText={units.weight} placeholder="30" autoFocus selectTextOnFocus />
            <View style={{ gap: 8 }}>
              <T v="small">FOR AT LEAST (REPS IN ONE SET)</T>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {REPS.map((r) => <Tag key={r} label={r === 1 ? '1 rep' : `${r} reps`} selected={draft.reps === r} onPress={() => setDraft({ ...draft, reps: r })} />)}
              </Row>
            </View>
            <View style={{ gap: 8 }}>
              <T v="small">DEADLINE</T>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {DEADLINES.map((d) => <Tag key={d.days} label={d.label} selected={draft.days === d.days} onPress={() => setDraft({ ...draft, days: d.days })} />)}
              </Row>
            </View>
            <Button size="lg" fullWidth onPress={save} iconLeft={<Ionicons name="flag" size={18} color={c.accentText} />}>Save goal</Button>
          </ScrollView>
        )}
      </Sheet>
    </Screen>
  );
}
