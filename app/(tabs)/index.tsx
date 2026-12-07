import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { DAY_MS, dayKey, startOfDay } from '@/database/db';
import { dailyTotals, dayLogs, sumMacros, waterTotal, addWater, undoWater } from '@/database/repositories/nutrition';
import { runsBetween } from '@/database/repositories/runs';
import { listWorkouts } from '@/database/repositories/workouts';
import { latestValue, series } from '@/database/repositories/body';
import { weekStart } from '@/features/analytics/summary';
import { trendLine } from '@/features/body/trend';
import { todayEnergy } from '@/features/profile/energy';
import { stepsOn } from '@/services/health';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, Icon, Row, Screen, T } from '@/components/ui';
import { LineChart, NetEnergyBar, Ring } from '@/components/charts';
import { QuickAdd } from '@/components/QuickAdd';
import { distOut, fmtDist, fmtWeight, round, weightOut } from '@/utils/units';
import { kcalMet, macroMet, proteinMet, waterMet } from '@/features/analytics/summary';

async function loadToday() {
  const today = dayKey(), t0 = startOfDay(), ws = weekStart();
  const from7 = ws; // calendar week, Monday first
  const [logs, water, steps, runsToday, gymToday, weight, weights, week7, runsWeek, gymWeek, energy] = await Promise.all([
    dayLogs(today), waterTotal(today), stepsOn(today),
    runsBetween(t0, t0 + DAY_MS), listWorkouts(20, t0, t0 + DAY_MS),
    latestValue('weight'), series('weight', Date.now() - 60 * DAY_MS),
    dailyTotals(dayKey(from7), today), runsBetween(ws, ws + 7 * DAY_MS), listWorkouts(50, ws, ws + 7 * DAY_MS), todayEnergy(),
  ]);
  const days = Array.from({ length: 7 }, (_, i) => {
    const t = from7 + i * DAY_MS;
    return { t, kcal: week7.find((d) => d.day === dayKey(t))?.kcal ?? 0 };
  });
  return {
    m: sumMacros(logs.map((l) => l.m)), water, steps, weight, weights, energy, days,
    runDist: runsToday.reduce((s, r) => s + (r.distance_m ?? 0), 0), gymDone: gymToday.length,
    weekKm: runsWeek.reduce((s, r) => s + (r.distance_m ?? 0), 0), weekGym: gymWeek.length,
  };
}

/** Small macro card with a ring (Cal AI pattern). */
function MacroMini({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  return (
    <Card style={{ flex: 1, padding: 12, alignItems: 'center', gap: 4 }}>
      <Ring value={value} max={goal} size={64} stroke={7} color={color} label={`${goal ? Math.round((value / goal) * 100) : 0}%`} />
      <T v="h3">{Math.round(value)}<T v="small">/{goal}g</T></T>
      {(label === 'Protein' ? proteinMet(value, goal) : macroMet(value, goal)) && <T v="small" color={color}>✓ goal hit</T>}
      <T v="small">{label}</T>
    </Card>
  );
}

export default function Dashboard() {
  const c = useColors();
  const { goals, units } = useSettings();
  const { data: d, reload } = useQuery(loadToday);
  const [showBurn, setShowBurn] = useState(false);
  if (!d) return <Screen><T v="muted">Loading…</T></Screen>;
  const today = dayKey();
  const left = goals.kcal - d.m.kcal;
  const tl = trendLine(d.weights);
  const wChange = tl.length > 1 ? tl[tl.length - 1].y - tl[0].y : null;
  const e = d.energy;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen>
        {/* week strip: one ring per day, filled by calories vs target */}
        <Row style={{ justifyContent: 'space-between' }}>
          {d.days.map((x) => {
            const isToday = dayKey(x.t) === today;
            const future = x.t > Date.now();
            return (
              <Pressable key={x.t} disabled={future} onPress={() => router.push('/nutrition')} style={{ alignItems: 'center', gap: 4, opacity: future ? 0.35 : 1 }}>
                <T v="small" color={isToday ? c.accent : c.muted}>{new Date(x.t).toLocaleDateString([], { weekday: 'short' }).slice(0, 3)}</T>
                <View style={{ borderRadius: 22, borderWidth: isToday ? 1.5 : 0, borderColor: c.accent, padding: 1 }}>
                  <Ring value={x.kcal} max={goals.kcal} size={38} stroke={4} color={x.kcal > goals.kcal * 1.1 ? c.danger : c.accent}
                    label={`${new Date(x.t).getDate()}`} labelColor={isToday ? c.accent : c.text} />
                </View>
              </Pressable>
            );
          })}
        </Row>

        {/* hero: eaten vs target */}
        <Card onPress={() => router.push('/nutrition')}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <T v="huge" style={{ fontSize: 48 }}>{Math.round(d.m.kcal).toLocaleString()}<T v="h3" color={c.muted}> /{goals.kcal.toLocaleString()}</T></T>
              <T v="muted">kcal eaten</T>
              <T v="h3" color={left >= 0 ? c.good : c.danger} style={{ marginTop: 6 }}>
                {left >= 0 ? `${Math.round(left).toLocaleString()} kcal left` : `${Math.round(-left).toLocaleString()} kcal over`}
              </T>
            </View>
            <Ring value={d.m.kcal} max={goals.kcal} size={104} stroke={10} label={kcalMet(d.m.kcal, goals.kcal) ? '✓' : `${Math.round((d.m.kcal / goals.kcal) * 100)}%`} sub={kcalMet(d.m.kcal, goals.kcal) ? 'goal hit' : undefined} />
          </Row>
        </Card>

        <Row style={{ alignItems: 'stretch' }}>
          <MacroMini label="Protein" value={d.m.protein} goal={goals.protein} color={c.protein} />
          <MacroMini label="Carbs" value={d.m.carbs} goal={goals.carbs} color={c.carbs} />
          <MacroMini label="Fat" value={d.m.fat} goal={goals.fat} color={c.fat} />
        </Row>

        {/* net energy (Bevel pattern): where today ends if you eat your target */}
        {e ? (
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View>
                <T v="big" color={e.tonight < 0 ? c.good : c.carbs}>{e.tonight < 0 ? '−' : '+'}{Math.abs(Math.round(e.tonight))} kcal</T>
                <T v="muted">Net energy today {e.eaten < e.target ? '(at your target)' : ''}</T>
              </View>
              <Pressable onPress={() => router.push('/forecast')} hitSlop={8}><T v="small" color={c.accent}>Forecast ›</T></Pressable>
            </Row>
            <NetEnergyBar value={e.tonight} />
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={6}><Icon name="flame" size={16} color={c.carbs} /><T v="small">Burn ~{Math.round(e.burnDay).toLocaleString()}</T></Row>
              <Row gap={6}><Icon name="restaurant" size={16} color={c.protein} /><T v="small">Eat {Math.round(Math.max(e.eaten, e.target)).toLocaleString()}</T></Row>
              <Pressable onPress={() => setShowBurn(!showBurn)} hitSlop={8}><T v="small" color={c.accent}>{showBurn ? 'Hide' : 'Why?'}</T></Pressable>
            </Row>
            {showBurn && (
              <View style={{ gap: 2 }}>
                <Row style={{ justifyContent: 'space-between' }}><T v="small">Resting: heart, brain, organs, breathing</T><T v="small">{Math.round(e.rest)}</T></Row>
                <Row style={{ justifyContent: 'space-between' }}><T v="small">Daily movement ({e.activityLabel.toLowerCase()})</T><T v="small">+{Math.round(e.movement)}</T></Row>
                <Row style={{ justifyContent: 'space-between' }}><T v="small">Training logged today</T><T v="small">+{Math.round(e.exercise)}</T></Row>
                {e.digestion > 0 && <T v="small" color={c.muted}>Digesting what you ate so far burns ~{Math.round(e.digestion)} kcal ({Math.round(e.digestProtein)} from protein). Protein costs the most to digest; this is already part of the burn above.</T>}
                <T v="small" color={c.muted}>Below 0 = you burn more than you eat → fat loss. Estimate; your weight trend confirms it.</T>
              </View>
            )}
          </Card>
        ) : (
          <Card onPress={() => router.push('/onboarding')}><T v="h3">Finish your profile</T><T v="muted">Add height, age and weight to see your daily balance.</T></Card>
        )}

        <Row style={{ alignItems: 'stretch' }}>
          <Card style={{ flex: 1 }} onPress={() => router.push('/workout')}>
            <Icon name="barbell" color={d.gymDone ? c.good : c.muted} />
            <T v="h2">{d.gymDone ? 'Done' : '—'}</T>
            <T v="small">Workout · {d.weekGym}/{goals.weeklyGym} wk</T>
          </Card>
          <Card style={{ flex: 1 }} onPress={() => router.push('/run')}>
            <Icon name="walk" color={d.runDist ? c.good : c.muted} />
            <T v="h2">{round(distOut(d.runDist, units), 1)}<T v="small"> {units.distance}</T></T>
            <T v="small">Run · {round(distOut(d.weekKm, units), 1)}/{round(distOut(goals.weeklyRunKm * 1000, units), 0)} wk</T>
          </Card>
          <Card style={{ flex: 1 }}>
            <Icon name="footsteps" color={c.protein} />
            <T v="h2">{d.steps == null ? '—' : d.steps >= 1000 ? `${(d.steps / 1000).toFixed(1)}k` : d.steps}</T>
            <T v="small">Steps · {goals.steps / 1000}k goal</T>
          </Card>
        </Row>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={6}><Icon name="water" color={c.protein} size={18} /><T v="h3">{(d.water / 1000).toFixed(2)} L</T><T v="small">of {(goals.waterMl / 1000).toFixed(1)} L</T>{waterMet(d.water, goals.waterMl) && <T v="small" color={c.protein}>✓ goal hit</T>}</Row>
            <Row gap={4}>
              <Btn small kind="secondary" title="+250" onPress={() => addWater(250, today).then(reload)} />
              <Btn small kind="ghost" icon="arrow-undo-outline" title="" onPress={() => undoWater(today).then(reload)} />
            </Row>
          </Row>
          <Bar value={d.water} max={goals.waterMl} color={c.protein} />
        </Card>

        <Card onPress={() => router.push('/body')}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View>
              <T v="small">WEIGHT</T>
              <T v="big">{fmtWeight(d.weight, units)}</T>
            </View>
            {wChange != null && <T v="muted">{wChange > 0 ? '▲' : '▼'} {Math.abs(round(weightOut(wChange, units), 1))} {units.weight} · 60 d</T>}
          </Row>
          {d.weights.length > 1
            ? <LineChart points={d.weights.map((w) => ({ x: w.recorded_at, y: weightOut(w.value, units) }))} trend={tl.map((p) => ({ x: p.x, y: weightOut(p.y, units) }))} height={80} />
            : <T v="small">Weigh in a few mornings to see your trend.</T>}
        </Card>
        <View style={{ height: 70 }} />
      </Screen>
      <QuickAdd onChanged={reload} />
    </View>
  );
}
