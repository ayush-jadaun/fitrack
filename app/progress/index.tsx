import { useState } from 'react';
import { haptic } from '@/components/motion';
import { View } from 'react-native';
import { router } from 'expo-router';
import { DAY_MS } from '@/database/db';
import { dailyActivity, distanceDistribution, monthStart, monthlyDistance, periodSummary, trainingStreaks, weekStart, weeklyDistance } from '@/features/analytics/summary';
import { Heatmap } from '@/components/Heatmap';
import { trendLine } from '@/features/body/trend';
import { series } from '@/database/repositories/body';
import { muscleVolume, strengthList } from '@/database/repositories/workouts';
import { StrengthRow } from '@/features/workouts/StrengthRow';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, CardSection, Empty, Item, Press, Row, Screen, Segmented, Stat, T, Loading } from '@/components/ui';
import { BarChart, LineChart } from '@/components/charts';
import { distOut, fmtDist, fmtPace, fmtWeight, lengthOut, weightOut } from '@/utils/units';

export default function Progress() {
  const c = useColors();
  const { goals, units } = useSettings();
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [moreRuns, setMoreRuns] = useState(false);
  const { data } = useQuery(async () => {
    const from = period === 'week' ? weekStart() : monthStart();
    const to = period === 'week' ? from + 7 * DAY_MS : new Date(new Date(from).setMonth(new Date(from).getMonth() + 1)).getTime();
    const prevFrom = period === 'week' ? from - 7 * DAY_MS : new Date(new Date(from).setMonth(new Date(from).getMonth() - 1)).getTime();
    const [cur, prev, weeks, months, dist, muscles, exercises, weight, waist, act] = await Promise.all([
      periodSummary(from, to, goals), periodSummary(prevFrom, from, goals), weeklyDistance(8), monthlyDistance(6),
      distanceDistribution(), muscleVolume(from, to), strengthList(), series('weight', Date.now() - 180 * DAY_MS), series('waist'), dailyActivity(182),
    ]);
    return { cur, prev, weeks, months, dist, muscles, exercises, weight, waist, act, streaks: trainingStreaks(act.byDay, act.from, act.days) };
  }, [period, goals]);

  if (!data) return <Loading />;
  const { cur, prev } = data;
  const delta = (a: number | null, b: number | null, fmt: (n: number) => string, _lowerIsBetter = false) => {
    if (a == null || b == null || b === 0) return undefined;
    const d = a - b;
    return `${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${fmt(Math.abs(d))} vs last ${period}`;
  };
  const wTrend = trendLine(data.weight);

  return (
    <Screen sticky={<Segmented value={period} onChange={(k) => { haptic.select(); setPeriod(k); }} options={[{ key: 'week', label: 'This week' }, { key: 'month', label: 'This month' }]} />}>
      <CardSection title="Consistency (6 months)" icon="flame" color={c.accent}>
        <Heatmap byDay={data.act.byDay} from={data.act.from} days={data.act.days} proteinGoal={goals.protein} streaks={data.streaks} />
      </CardSection>

      <CardSection title="Running" icon="walk" color={c.good}>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Runs" value={`${cur.runs}`} sub={delta(cur.runs, prev.runs, (n) => `${n}`)} />
          <Stat label="Distance" value={fmtDist(cur.runDistance, units, 1)} sub={delta(cur.runDistance, prev.runDistance, (n) => fmtDist(n, units, 1))} />
          <Stat label="Avg pace" value={fmtPace(cur.avgPace, units)} sub={delta(cur.avgPace, prev.avgPace, (n) => `${Math.round(n)}s/km`, true)} />
        </Row>
      </CardSection>

      <CardSection title="Strength" icon="barbell" color={c.accent}>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Sessions" value={`${cur.gymSessions}`} sub={`target ${period === 'week' ? goals.weeklyGym : goals.weeklyGym * 4}`} />
          <Stat label="Time" value={`${Math.round(cur.gymMinutes)} min`} sub={delta(cur.gymMinutes, prev.gymMinutes, (n) => `${Math.round(n)} min`)} />
        </Row>
        {data.muscles.length > 0 && data.muscles.map((m) => (
          <View key={m.category} style={{ gap: 3 }}>
            <Row style={{ justifyContent: 'space-between' }}><T v="muted">{m.category}</T><T v="muted">{m.sets} sets</T></Row>
            <Bar value={m.volume} max={data.muscles[0].volume} />
          </View>
        ))}
      </CardSection>

      <CardSection title="Nutrition" icon="restaurant" color={c.carbs}>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Avg kcal" value={cur.avgKcal == null ? '—' : `${Math.round(cur.avgKcal)}`} sub={`target ${goals.kcal}`} />
          <Stat label="Avg protein" value={cur.avgProtein == null ? '—' : `${Math.round(cur.avgProtein)} g`} sub={`target ${goals.protein} g`} />
        </Row>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Calorie target met" value={`${cur.kcalDaysMet}/${cur.loggedDays}`} sub="within ±10 %" />
          <Stat label="Protein target met" value={`${cur.proteinDaysMet}/${cur.loggedDays}`} sub="days" />
        </Row>
        {cur.macroSplit && (
          <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden' }}>
            <View style={{ flex: cur.macroSplit.p, backgroundColor: c.protein }} />
            <View style={{ flex: cur.macroSplit.c, backgroundColor: c.carbs }} />
            <View style={{ flex: cur.macroSplit.f, backgroundColor: c.fat }} />
          </View>
        )}
        {cur.macroSplit && <T v="small">Calories from protein {Math.round(cur.macroSplit.p * 100)}% · carbs {Math.round(cur.macroSplit.c * 100)}% · fat {Math.round(cur.macroSplit.f * 100)}%</T>}
      </CardSection>

      <CardSection title="Body" icon="body" color={c.fat}>
        <Item icon="body-outline" title={`Avg weight ${fmtWeight(cur.avgWeight, units)}`} sub="Measurements, body fat, photos" onPress={() => router.push('/body')} />
        {data.weight.length > 1 && (
          <LineChart points={data.weight.map((w) => ({ x: w.recorded_at, y: weightOut(w.value, units) }))} trend={wTrend.map((p) => ({ x: p.x, y: weightOut(p.y, units) }))} />
        )}
        {data.waist.length > 1 && (<>
          <T v="small">WAIST ({units.length})</T>
          <LineChart points={data.waist.map((w) => ({ x: w.recorded_at, y: lengthOut(w.value, units) }))} height={100} />
        </>)}
      </CardSection>

      <CardSection title={`Weekly distance (${units.distance})`} icon="bar-chart" color={c.good}
        right={<Press hitSlop={8} haptics={false} onPress={() => { haptic.select(); setMoreRuns(!moreRuns); }}><T v="small" color={c.accent}>{moreRuns ? 'Less' : 'More charts'}</T></Press>}>
        <BarChart values={data.weeks.map((w) => distOut(w.distance_m, units))} labels={data.weeks.map((w) => `${new Date(w.start).getDate()}/${new Date(w.start).getMonth() + 1}`)} fmt={(n) => n.toFixed(1)} target={distOut(goals.weeklyRunKm * 1000, units)} />
      </CardSection>
      {moreRuns && (<>
      <CardSection title={`Monthly distance (${units.distance})`} icon="bar-chart" color={c.good}>
        <BarChart values={data.months.map((m) => distOut(m.distance_m, units))} labels={data.months.map((m) => new Date(m.start).toLocaleDateString([], { month: 'short' }))} fmt={(n) => n.toFixed(0)} />
        <T v="small">Runs per month: {data.months.map((m) => m.runs).join(' · ')}</T>
      </CardSection>
      <CardSection title="Run distance distribution" icon="stats-chart" color={c.good}>
        <BarChart values={data.dist} labels={['<3k', '3-5k', '5-10k', '10-21k', '21k+']} height={110} />
      </CardSection>
      </>)}

      <CardSection title="Strength progression" icon="trending-up" color={c.protein}>
        {data.exercises.length === 0 && <Empty text="Complete workouts to see per-exercise progress." />}
        {data.exercises.slice(0, 5).map((e) => <StrengthRow key={e.id} e={e} />)}
        {data.exercises.length > 5 && (
          <Item icon="list-outline" title={`Show all ${data.exercises.length}`} sub="Search, sort by recent, gain or A–Z" onPress={() => router.push('/progress/strength')} />
        )}
      </CardSection>

      <CardSection title="More" icon="ellipsis-horizontal" color={c.muted}>
        <Item icon="telescope-outline" title="Forecast" sub="Fat & muscle in 4-12 weeks" onPress={() => router.push('/forecast')} />
        <Item icon="images-outline" iconColor={c.fat} title="Progress photos" sub="Private, compare side by side" onPress={() => router.push({ pathname: '/body', params: { tab: 'photos' } })} />
      </CardSection>
    </Screen>
  );
}
