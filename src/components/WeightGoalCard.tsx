import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { weightGoalStatus } from '@/features/profile/weightGoal';
import { useSettings } from '@/hooks/useSettings';
import { startOfDay } from '@/database/db';
import { round, weightOut } from '@/utils/units';
import { useColors } from './theme';
import { Bar, Card, Info, Row, T } from './ui';

const fmtDate = (t: number) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** Home: "81.5 → 71.5 kg by 8 Mar", progress bar and whether you're on track. Hidden without a goal. */
export function WeightGoalCard({ currentKg }: { currentKg: number | null }) {
  const c = useColors();
  const { goals, units } = useSettings();
  // read each render (day granularity): the Fitness tab stays mounted for days, a mount-time clock would freeze
  const now = startOfDay();
  const g = goals.weightGoal;
  if (!g || currentKg == null) return null;
  const s = weightGoalStatus(g, currentKg, now);
  const w = (kg: number) => `${round(weightOut(kg, units), 1)}`;
  const col = { done: c.good, 'on-track': c.good, behind: c.warn, missed: c.danger }[s.status];
  const label = {
    done: 'Goal reached!',
    'on-track': `On track · ${round(weightOut(s.perWeek ?? 0, units), 2)} ${units.weight}/wk to go`,
    behind: `Behind · need ${round(weightOut(s.perWeek ?? 0, units), 2)} ${units.weight}/wk now`,
    missed: 'Deadline passed. Set a new date.',
  }[s.status];
  return (
    <Card onPress={() => router.push('/settings/targets')} style={{ gap: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3">{`${w(g.startKg)} → ${w(g.targetKg)} ${units.weight}`}</T>
        <T v="small">{`by ${fmtDate(g.targetAt)} · ${Math.ceil(s.weeksLeft)} wk left`}</T>
      </Row>
      <Bar value={s.pct} max={1} color={col} />
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="small" color={col}>{label}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T v="small">{`${w(s.toGo)} ${units.weight} to go`}</T>
          <Pressable hitSlop={8}>
            <Info title="Weight goal" size={14} text={`You should be about ${w(s.expected)} ${units.weight} today on a straight line to your goal (within 0.5 ${units.weight} counts as on track; water makes the scale swing).\n\nStill needed: ~${Math.round(s.deficitPerDay ?? 0)} kcal a day below your burn. Use the weekly average weight, not one day.`} />
          </Pressable>
        </View>
      </Row>
    </Card>
  );
}
