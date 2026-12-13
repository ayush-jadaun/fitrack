import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { e1rm, exerciseHistory, exercisePRs, getExercise, sessionsSeries } from '@/database/repositories/workouts';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { CardSection, Item, Row, Screen, Stat, T, Loading, Info } from '@/components/ui';
import { Badge } from '@/components/nm/badge';
import { EmptyState } from '@/components/nm/empty-state';
import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { LineChart } from '@/components/charts';
import { round, weightOut } from '@/utils/units';
import { ExerciseMotion } from '@/components/ExerciseDemo';
import { demoImages } from '@/features/workouts/demoMap';

export default function ExerciseScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useSettings((s) => s.units);
  const [howTo, setHowTo] = useState<boolean | null>(null); // null = default: open only until there are records
  const [allSessions, setAllSessions] = useState(false);
  const { data } = useQuery(async () => {
    const [ex, rows] = await Promise.all([getExercise(id), exerciseHistory(id)]);
    return { ex, prs: exercisePRs(rows), sessions: sessionsSeries(rows) };
  }, [id]);
  if (!data?.ex) return <Loading />;
  const { ex, prs, sessions } = data;
  const w = (kg: number) => `${round(weightOut(kg, units), 1)} ${units.weight}`;

  return (
    <Screen>
      <View style={{ gap: 8 }}>
        <T v="h1">{ex.name}</T>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <Badge>{ex.category}</Badge>
          <Badge variant="secondary">{ex.equipment}</Badge>
          {ex.is_custom ? <Badge variant="info" appearance="soft">custom</Badge> : null}
        </Row>
      </View>
      {/* the how-to (photos, muscle maps, cues) is long: behind a tap once you've logged it, open while it's new */}
      {ex.primary_muscles || ex.instructions ? (
        (howTo ?? !prs.heaviest) ? (
          <CardSection title="How to" icon="information-circle-outline">
            <ExerciseMotion id={ex.id} name={ex.name} primary={ex.primary_muscles} secondary={ex.secondary_muscles} />
            {demoImages(ex.id) && <T v="small">Images: free-exercise-db (public domain)</T>}
            {ex.primary_muscles ? <T>Primary: {ex.primary_muscles}{ex.secondary_muscles ? `\nSecondary: ${ex.secondary_muscles}` : ''}</T> : null}
            {ex.instructions ? <T v="muted">{ex.instructions}</T> : null}
          </CardSection>
        ) : (
          <Item icon="information-circle-outline" title="How to do it" sub={ex.primary_muscles || undefined} onPress={() => setHowTo(true)} />
        )
      ) : null}

      {!prs.heaviest ? (
        <EmptyState icon={<Ionicons name="trophy-outline" size={36} color={c.accent} />} title="No records yet"
          description="Log this exercise in a workout and your records and progress chart show up here." />
      ) : (
        <CardSection title="Personal records" icon="trophy-outline" right={<Info title="Est. max (1 rep)" text="The heaviest weight you could probably lift once, worked out from your sets: weight × (1 + reps ÷ 30). E.g. 60 kg × 8 reps ≈ 76 kg. It compares a heavy 5 with a light 12, so if it goes up, you got stronger." />}>
          <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
            <Stat label="Heaviest" value={w(prs.heaviest.weight_kg)} sub={`× ${prs.heaviest.reps}`} color={c.accent} />
            <Stat label="Est. max (1 rep)" value={w(e1rm(prs.bestE1rm!.weight_kg, prs.bestE1rm!.reps))} sub={`${round(weightOut(prs.bestE1rm!.weight_kg, units), 1)} × ${prs.bestE1rm!.reps}`} />
          </Row>
          <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
            <Stat label="Most reps" value={`${prs.mostReps!.reps}`} sub={`@ ${w(prs.mostReps!.weight_kg)}`} />
          </Row>
        </CardSection>
      )}

      {sessions.length > 1 && (
        <CardSection title={`Est. max for 1 rep (${units.weight})`} icon="trending-up">
          <LineChart points={sessions.map((s) => ({ x: s.t, y: weightOut(s.e1rm, units) }))} />
        </CardSection>
      )}

      {sessions.length > 0 && (
        <CardSection title="History" icon="time-outline" right={<T v="small">top set per session</T>}>
          {[...sessions].reverse().slice(0, allSessions ? undefined : 5).map((s) => (
            <Row key={s.t} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: c.border }}>
              <View style={{ flex: 1 }}>
                <T v="h3">{`${w(s.top.weight_kg)} × ${s.top.reps}`}</T>
                <T v="small">{`${new Date(s.t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}`}</T>
              </View>
              <Badge variant="secondary">{`max ~${round(weightOut(s.e1rm, units), 1)}`}</Badge>
            </Row>
          ))}
          {!allSessions && sessions.length > 5 && <Item icon="chevron-down" title={`Show all ${sessions.length}`} onPress={() => setAllSessions(true)} right={<View />} />}
        </CardSection>
      )}

    </Screen>
  );
}
