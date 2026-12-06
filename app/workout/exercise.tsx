import { useLocalSearchParams } from 'expo-router';
import { e1rm, exerciseHistory, exercisePRs, getExercise, sessionsSeries } from '@/database/repositories/workouts';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Empty, Item, Row, Screen, Section, Stat, T } from '@/components/ui';
import { LineChart } from '@/components/charts';
import { round, weightOut } from '@/utils/units';

export default function ExerciseScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useSettings((s) => s.units);
  const { data } = useQuery(async () => {
    const [ex, rows] = await Promise.all([getExercise(id), exerciseHistory(id)]);
    return { ex, prs: exercisePRs(rows), sessions: sessionsSeries(rows) };
  }, [id]);
  if (!data?.ex) return <Screen><T v="muted">Loading…</T></Screen>;
  const { ex, prs, sessions } = data;
  const w = (kg: number) => `${round(weightOut(kg, units), 1)} ${units.weight}`;

  return (
    <Screen>
      <T v="h1">{ex.name}</T>
      <T v="muted">{ex.category} · {ex.equipment}{ex.is_custom ? ' · custom' : ''}</T>
      {ex.primary_muscles ? <T>Primary: {ex.primary_muscles}{ex.secondary_muscles ? `\nSecondary: ${ex.secondary_muscles}` : ''}</T> : null}
      {ex.instructions ? <T v="muted">{ex.instructions}</T> : null}

      <Section title="Personal records">
        {!prs.heaviest ? <Empty text="Log this exercise to see records." /> : (
          <Row style={{ flexWrap: 'wrap' }}>
            <Stat label="Heaviest" value={w(prs.heaviest.weight_kg)} sub={`× ${prs.heaviest.reps}`} color={c.accent} />
            <Stat label="Best e1RM" value={w(e1rm(prs.bestE1rm!.weight_kg, prs.bestE1rm!.reps))} sub={`${round(weightOut(prs.bestE1rm!.weight_kg, units), 1)} × ${prs.bestE1rm!.reps}`} />
            <Stat label="Most reps" value={`${prs.mostReps!.reps}`} sub={`@ ${w(prs.mostReps!.weight_kg)}`} />
            <Stat label="Best volume" value={w(prs.bestVolume?.v ?? 0)} sub="one session" />
          </Row>
        )}
      </Section>

      {sessions.length > 1 && (
        <Section title={`Estimated 1RM (${units.weight})`}>
          <LineChart points={sessions.map((s) => ({ x: s.t, y: weightOut(s.e1rm, units) }))} />
        </Section>
      )}

      <Section title="History (top set per session)">
        {[...sessions].reverse().map((s) => (
          <Item key={s.t} title={`${w(s.top.weight_kg)} × ${s.top.reps}`}
            sub={`${new Date(s.t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })} · volume ${w(s.volume)}`}
            right={<T v="muted">e1RM {round(weightOut(s.e1rm, units), 1)}</T>} />
        ))}
      </Section>
      <T v="small">e1RM uses the Epley formula (weight × (1 + reps/30)), capped at 12 reps.</T>
    </Screen>
  );
}
