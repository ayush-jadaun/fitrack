import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GROUPS, type Group } from '@/features/workouts/muscles';
import type { reviewWorkout } from '@/features/workouts/split';
import { useColors } from './theme';
import { CardSection, Info, Row, T } from './ui';
import { BarChart, Ring } from './charts';

type Review = ReturnType<typeof reviewWorkout>;
export const scoreColor = (s: number, c: ReturnType<typeof useColors>) => (s >= 80 ? c.good : s >= 60 ? c.warn : c.danger);

/** Score ring, sets per muscle, what went well, what to change. */
export function WorkoutReview({ r }: { r: Review }) {
  const c = useColors();
  const muscles = (Object.keys(r.perMuscle) as Group[]).filter((g) => r.perMuscle[g].perWeek > 0)
    .sort((a, b) => r.perMuscle[b].perWeek - r.perMuscle[a].perWeek).slice(0, 8);
  return (
    <CardSection title="Session review" icon="analytics-outline" right={<Info title="Session score" text={'Out of 100:\n• Volume (40): 16+ working sets is a full session\n• Coverage (30): every muscle of that day hit (e.g. legs = quads, hamstrings, glutes, inner thigh, calves, abs)\n• Quality (30): 3+ sets per exercise, reps between 6 and 20'} />}>
      <Row gap={16}>
        <Ring value={r.score} max={100} size={86} stroke={9} color={scoreColor(r.score, c)} label={`${r.score}`} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="h3">{`${r.type} day`}</T>
          <T v="small">{`${r.sets} working sets · ${r.score >= 80 ? 'great session' : r.score >= 60 ? 'decent, room to grow' : 'needs more work'}`}</T>
        </View>
      </Row>
      {muscles.length > 0 && (
        <>
          <T v="small">SETS PER MUSCLE (helper muscles count half; 3–6 per session is the target)</T>
          <BarChart values={muscles.map((g) => r.perMuscle[g].perWeek)} labels={muscles.map((g) => GROUPS[g].split(' ')[0].slice(0, 7))} target={3} height={130}
            fmt={(n) => `${Math.round(n * 10) / 10}`} />
        </>
      )}
      {r.good.map((g) => <Row key={g} gap={8} style={{ alignItems: 'flex-start' }}><Ionicons name="checkmark-circle" size={17} color={c.good} /><T style={{ flex: 1 }}>{g}</T></Row>)}
      {r.fix.map((f) => <Row key={f} gap={8} style={{ alignItems: 'flex-start' }}><Ionicons name="arrow-forward-circle" size={17} color={c.warn} /><T style={{ flex: 1 }}>{f}</T></Row>)}
    </CardSection>
  );
}
