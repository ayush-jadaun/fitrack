import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { goalsWithProgress, type Exercise } from '@/database/repositories/workouts';
import { fmtSpan } from '@/features/workouts/goals';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Card, Info, Loading, Row, Screen, T } from '@/components/ui';
import { ExercisePicker } from '@/components/ExercisePicker';
import { GoalSheet } from '@/components/GoalSheet';
import { Button } from '@/components/nm/button';
import { EmptyState } from '@/components/nm/empty-state';
import { round, weightOut } from '@/utils/units';

type G = Awaited<ReturnType<typeof goalsWithProgress>>[number];

/** One card per exercise: its ladder of steps, and progress toward the next one. Tap for the full goal screen. */
export default function Goals() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const { data, reload } = useQuery(goalsWithProgress);
  const [picker, setPicker] = useState(false);
  const [adding, setAdding] = useState<{ id: string; name: string } | null>(null);
  if (!data) return <Loading />;
  const kg = (v: number) => `${round(weightOut(v, units), 1)}`;

  const byEx = new Map<string, G[]>();
  for (const g of data) byEx.set(g.exercise_id, [...(byEx.get(g.exercise_id) ?? []), g]);
  const ladders = [...byEx.values()].map((steps) => {
    steps.sort((a, b) => a.target_kg - b.target_kg);
    const next = steps.find((s) => s.p.status !== 'done') ?? null;
    return { steps, next, name: steps[0].name, reps: steps[0].reps, exercise_id: steps[0].exercise_id };
  }).sort((a, b) => Number(!a.next) - Number(!b.next) || (a.next?.deadline ?? 9e15) - (b.next?.deadline ?? 9e15));

  const statusText = (g: G) => {
    const p = g.p;
    if (p.status === 'overdue') return { color: c.danger, text: `Deadline passed ${fmtSpan(-p.daysLeft!)} ago` };
    const left = p.daysLeft != null ? ` · ${fmtSpan(p.daysLeft)} left` : '';
    if (p.status === 'on-track') return { color: c.good, text: `On track · ~${fmtSpan(p.etaDays!)}${left}` };
    if (p.status === 'behind') return { color: c.warn, text: `Needs ~${fmtSpan(p.etaDays!)} at this pace${left}` };
    return { color: c.muted, text: p.daysLeft != null ? `${fmtSpan(p.daysLeft)} left` : 'No deadline' };
  };

  return (
    <Screen footer={ladders.length ? (
      <View style={{ flex: 1 }}>
        <Button size="lg" fullWidth onPress={() => setPicker(true)} iconLeft={<Ionicons name="add" size={20} color={c.accentText} />}>Add a goal</Button>
      </View>
    ) : undefined}>
      {ladders.length === 0 ? (
        <EmptyState icon={<Ionicons name="flag-outline" size={36} color={c.accent} />} title="No goals yet"
          description="Pick an exercise and set steps to reach, e.g. Chest Press 30 kg, then 50, then 70."
          action={{ label: 'Add a goal', onPress: () => setPicker(true) }} />
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small">{`${ladders.length} GOAL${ladders.length === 1 ? '' : 'S'}`}</T>
            <Info title="Strength goals" text={'Each goal is one exercise with steps (e.g. 30 → 50 → 70 kg). A step counts when a logged set reaches it with at least the goal\'s reps, or when you tick it yourself. Tap a goal for its chart and timeline.'} />
          </Row>
          {ladders.map((l) => {
            const s = l.next ? statusText(l.next) : null;
            return (
              <Card key={l.exercise_id} onPress={() => router.push({ pathname: '/workout/goal', params: { ex: l.exercise_id } })} style={{ gap: 12 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <View style={{ flex: 1 }}>
                    <T v="h3" numberOfLines={1}>{l.name}</T>
                    <T v="small">{l.reps > 1 ? `for ${l.reps} reps` : 'heaviest single'}</T>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={c.muted} />
                </Row>
                {/* ladder chips: ✓ reached, ● next, ○ later */}
                <Row gap={6} style={{ flexWrap: 'wrap' }}>
                  {l.steps.map((g) => {
                    const done = g.p.status === 'done', isNext = g.id === l.next?.id;
                    return (
                      <View key={g.id} style={{
                        flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
                        backgroundColor: done ? `${c.good}22` : isNext ? `${c.accent}22` : 'transparent',
                        borderWidth: 1, borderColor: done ? c.good : isNext ? c.accent : c.line,
                      }}>
                        {done && <Ionicons name="checkmark" size={12} color={c.good} />}
                        <T v="small" color={done ? c.good : isNext ? c.accent : c.muted} style={{ fontWeight: '700' }}>{`${kg(g.target_kg)} ${units.weight}`}</T>
                      </View>
                    );
                  })}
                </Row>
                {l.next ? (
                  <View style={{ gap: 6 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <T v="small" color={c.text}>{l.next.p.best ? `${kg(l.next.p.best)} / ${kg(l.next.target_kg)} ${units.weight}` : `Next: ${kg(l.next.target_kg)} ${units.weight}`}</T>
                      <T v="small">{Math.round(l.next.p.pct * 100)}%</T>
                    </Row>
                    <Bar value={l.next.p.best} max={l.next.target_kg} />
                    {s && <T v="small" color={s.color}>{s.text}</T>}
                  </View>
                ) : (
                  <Row gap={6}><Ionicons name="trophy" size={15} color={c.good} /><T v="small" color={c.good}>All steps reached. Add the next one.</T></Row>
                )}
              </Card>
            );
          })}
        </>
      )}

      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={(e: Exercise) => {
        setPicker(false);
        // an exercise that already has a goal: open it instead of starting a second ladder
        if (byEx.has(e.id)) router.push({ pathname: '/workout/goal', params: { ex: e.id } });
        else setAdding({ id: e.id, name: e.name });
      }} />
      <GoalSheet exercise={adding} existing={[]} onClose={(saved) => { setAdding(null); if (saved) reload(); }} />
    </Screen>
  );
}
