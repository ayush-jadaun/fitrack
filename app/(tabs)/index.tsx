import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { DAY_MS, dayKey, startOfDay } from '@/database/db';
import { dayLogs, sumMacros, waterTotal, addWater, undoWater } from '@/database/repositories/nutrition';
import { runsBetween } from '@/database/repositories/runs';
import { listWorkouts, workoutCalories } from '@/database/repositories/workouts';
import { latestValue, series } from '@/database/repositories/body';
import { last7Activity, weekStart, weeklyDistance } from '@/features/analytics/summary';
import { trendLine } from '@/features/body/trend';
import { stepsOn } from '@/services/health';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Btn, Icon, Row, Screen, Section, Stat, T } from '@/components/ui';
import { BarChart, LineChart, Ring } from '@/components/charts';
import { distOut, fmtDist, fmtWeight, round, weightOut } from '@/utils/units';

async function loadToday() {
  const today = dayKey(), t0 = startOfDay(), ws = weekStart();
  const [logs, water, steps, runsToday, gymToday, weight, weights, week, runsWeek, gymWeek, mileage] = await Promise.all([
    dayLogs(today), waterTotal(today), stepsOn(today),
    runsBetween(t0, t0 + DAY_MS), listWorkouts(20, t0, t0 + DAY_MS),
    latestValue('weight'), series('weight', Date.now() - 60 * DAY_MS),
    last7Activity(), runsBetween(ws, ws + 7 * DAY_MS), listWorkouts(50, ws, ws + 7 * DAY_MS), weeklyDistance(8),
  ]);
  const burnedRuns = runsToday.reduce((s, r) => s + (r.calories ?? 0), 0);
  const burnedGym = gymToday.reduce((s, w) => s + workoutCalories(w.start_time, w.end_time, weight), 0);
  return {
    m: sumMacros(logs.map((l) => l.m)), water, steps, weight, weights,
    runDist: runsToday.reduce((s, r) => s + (r.distance_m ?? 0), 0),
    gymDone: gymToday.length, burned: burnedRuns + burnedGym,
    week, weekKm: runsWeek.reduce((s, r) => s + (r.distance_m ?? 0), 0), weekGym: gymWeek.length, mileage,
  };
}

export default function Dashboard() {
  const c = useColors();
  const { goals, units } = useSettings();
  const { data: d, reload } = useQuery(loadToday);
  if (!d) return <Screen><T v="muted">Loading…</T></Screen>;
  const today = dayKey();
  const kcalLeft = goals.kcal - d.m.kcal;
  const tl = trendLine(d.weights);
  const wChange = tl.length > 1 ? tl[tl.length - 1].y - tl[0].y : null;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-around' }}>
        <Pressable onPress={() => router.push('/nutrition')}>
          <Ring value={d.m.kcal} max={goals.kcal} size={140} label={`${Math.round(d.m.kcal)}`} sub={`of ${goals.kcal} kcal`} />
        </Pressable>
        <Pressable onPress={() => router.push('/nutrition')}>
          <Ring value={d.m.protein} max={goals.protein} size={140} color={c.protein} label={`${Math.round(d.m.protein)} g`} sub={`of ${goals.protein} g protein`} />
        </Pressable>
      </Row>
      <T v="muted" style={{ textAlign: 'center' }}>
        {kcalLeft >= 0 ? `${Math.round(kcalLeft)} kcal left` : `${Math.round(-kcalLeft)} kcal over`} · {Math.max(0, Math.round(goals.protein - d.m.protein))} g protein to go
      </T>

      <View style={{ gap: 8 }}>
        {([['Carbs', d.m.carbs, goals.carbs, c.carbs], ['Fat', d.m.fat, goals.fat, c.fat], ['Fibre', d.m.fibre, goals.fibre, c.good]] as const).map(([l, v, g, col]) => (
          <View key={l} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}><T v="muted">{l}</T><T v="muted">{Math.round(v)} / {g} g</T></Row>
            <Bar value={v} max={g} color={col} />
          </View>
        ))}
      </View>

      <Section title="Activity today">
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Steps" value={d.steps == null ? '—' : d.steps.toLocaleString()} sub={`goal ${goals.steps.toLocaleString()}`} />
          <Stat label="Distance" value={fmtDist(d.runDist, units, 1)} />
          <Stat label="Workout" value={d.gymDone ? 'Done' : '—'} color={d.gymDone ? c.good : undefined} />
          <Stat label="Burned (est.)" value={`${Math.round(d.burned)}`} sub="kcal, not added to budget" />
        </Row>
        {d.steps != null && <Bar value={d.steps} max={goals.steps} />}
      </Section>

      <Section title="Water" right={<T v="muted">{Math.round(d.water)} / {goals.waterMl} ml</T>}>
        <Bar value={d.water} max={goals.waterMl} color={c.protein} />
        <Row>
          {[250, 500].map((ml) => (
            <Btn key={ml} small kind="secondary" icon="water-outline" title={`+${ml} ml`} onPress={() => addWater(ml, today).then(reload)} style={{ flex: 1 }} />
          ))}
          <Btn small kind="ghost" icon="arrow-undo-outline" title="Undo" onPress={() => undoWater(today).then(reload)} />
        </Row>
      </Section>

      <Section title="This week">
        <Row style={{ justifyContent: 'space-between' }}>
          {d.week.map((x) => (
            <View key={x.day} style={{ alignItems: 'center', gap: 6 }}>
              <View style={{
                width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
                backgroundColor: x.run || x.gym ? c.accent : c.surface,
              }}>
                {x.gym ? <Icon name="barbell" size={16} color={c.accentText} /> : x.run ? <Icon name="walk" size={16} color={c.accentText} /> : null}
              </View>
              <T v="small">{'SMTWTFS'[new Date(x.day).getDay()]}</T>
            </View>
          ))}
        </Row>
        <Row>
          <Stat label="Run" value={`${round(distOut(d.weekKm, units), 1)} / ${round(distOut(goals.weeklyRunKm * 1000, units), 1)}`} sub={units.distance} />
          <Stat label="Gym" value={`${d.weekGym} / ${goals.weeklyGym}`} sub="sessions" />
        </Row>
      </Section>

      <Pressable onPress={() => router.push('/body')}>
        <Section title="Weight" right={<Icon name="chevron-forward" size={16} color={c.muted} />}>
          <Row>
            <T v="big">{fmtWeight(d.weight, units)}</T>
            {wChange != null && <T v="muted">{wChange > 0 ? '▲' : '▼'} {Math.abs(round(weightOut(wChange, units), 1))} {units.weight} trend, 60d</T>}
          </Row>
          {d.weights.length > 1 && (
            <LineChart points={d.weights.map((w) => ({ x: w.recorded_at, y: weightOut(w.value, units) }))} trend={tl.map((p) => ({ x: p.x, y: weightOut(p.y, units) }))} height={110} />
          )}
          {d.weight == null && <T v="muted">Tap to log your first weigh-in.</T>}
        </Section>
      </Pressable>

      <Section title={`Running mileage (${units.distance}/week)`}>
        <BarChart
          values={d.mileage.map((w) => distOut(w.distance_m, units))}
          labels={d.mileage.map((w) => `${new Date(w.start).getDate()}/${new Date(w.start).getMonth() + 1}`)}
          fmt={(n) => n.toFixed(1)}
          target={distOut(goals.weeklyRunKm * 1000, units)}
          height={130}
        />
      </Section>
    </Screen>
  );
}
