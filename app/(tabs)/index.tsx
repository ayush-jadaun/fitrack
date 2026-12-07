import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { DAY_MS, dayKey, startOfDay } from '@/database/db';
import { dayLogs, sumMacros, waterTotal, addWater, undoWater } from '@/database/repositories/nutrition';
import { runsBetween } from '@/database/repositories/runs';
import { listWorkouts } from '@/database/repositories/workouts';
import { latestValue, series } from '@/database/repositories/body';
import { last7Activity, weekStart } from '@/features/analytics/summary';
import { trendLine } from '@/features/body/trend';
import { todayEnergy } from '@/features/profile/energy';
import { stepsOn } from '@/services/health';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, Icon, Row, Screen, Stat, T } from '@/components/ui';
import { LineChart, Ring } from '@/components/charts';
import { distOut, fmtDist, fmtWeight, round, weightOut } from '@/utils/units';

async function loadToday() {
  const today = dayKey(), t0 = startOfDay(), ws = weekStart();
  const [logs, water, steps, runsToday, gymToday, weight, weights, week, runsWeek, gymWeek, energy] = await Promise.all([
    dayLogs(today), waterTotal(today), stepsOn(today),
    runsBetween(t0, t0 + DAY_MS), listWorkouts(20, t0, t0 + DAY_MS),
    latestValue('weight'), series('weight', Date.now() - 60 * DAY_MS),
    last7Activity(), runsBetween(ws, ws + 7 * DAY_MS), listWorkouts(50, ws, ws + 7 * DAY_MS), todayEnergy(),
  ]);
  return {
    m: sumMacros(logs.map((l) => l.m)), water, steps, weight, weights, energy,
    runDist: runsToday.reduce((s, r) => s + (r.distance_m ?? 0), 0),
    gymDone: gymToday.length,
    week, weekKm: runsWeek.reduce((s, r) => s + (r.distance_m ?? 0), 0), weekGym: gymWeek.length,
  };
}

export default function Dashboard() {
  const c = useColors();
  const { goals, units } = useSettings();
  const { data: d, reload } = useQuery(loadToday);
  const [showBurn, setShowBurn] = useState(false);
  if (!d) return <Screen><T v="muted">Loading…</T></Screen>;
  const today = dayKey();
  const kcalLeft = goals.kcal - d.m.kcal;
  const tl = trendLine(d.weights);
  const wChange = tl.length > 1 ? tl[tl.length - 1].y - tl[0].y : null;
  const e = d.energy;

  return (
    <Screen>
      <Card onPress={() => router.push('/nutrition')}>
        <Row style={{ justifyContent: 'space-around' }}>
          <Ring value={d.m.kcal} max={goals.kcal} size={128} label={`${Math.round(d.m.kcal)}`} sub={`/ ${goals.kcal} kcal`} />
          <Ring value={d.m.protein} max={goals.protein} size={128} color={c.protein} label={`${Math.round(d.m.protein)} g`} sub={`/ ${goals.protein} g protein`} />
        </Row>
        <T v="muted" style={{ textAlign: 'center' }}>
          {kcalLeft >= 0 ? `${Math.round(kcalLeft)} kcal left` : `${Math.round(-kcalLeft)} kcal over`} · {Math.max(0, Math.round(goals.protein - d.m.protein))} g protein to go
        </T>
        <Row gap={10}>
          {([['Carbs', d.m.carbs, goals.carbs, c.carbs], ['Fat', d.m.fat, goals.fat, c.fat], ['Fibre', d.m.fibre, goals.fibre, c.good]] as const).map(([l, v, g, col]) => (
            <View key={l} style={{ flex: 1, gap: 4 }}>
              <T v="small">{l} {Math.round(v)}/{g}</T>
              <Bar value={v} max={g} color={col} />
            </View>
          ))}
        </Row>
      </Card>

      {e ? (
        <Card onPress={() => router.push('/forecast')}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="small">CALORIE BALANCE TODAY</T>
            <T v="small" color={c.accent}>Forecast ›</T>
          </Row>
          {/* one clear sentence: where today ends up, and why */}
          <T v="h2">
            You'll end today{' '}
            <T v="h2" color={e.tonight < 0 ? c.good : c.carbs}>{Math.abs(Math.round(e.tonight))} kcal {e.tonight < 0 ? 'under' : 'over'}</T>
            {' '}what you burn
          </T>
          <T v="small">
            {e.tonight < 0 ? `≈ ${(-e.tonight / 7700 * 1000).toFixed(0)} g of fat lost today` : 'Surplus: fuels muscle gain, but adds weight'}
            {e.eaten < e.target ? `, if you eat your ${e.target.toLocaleString()} kcal target` : ''}
          </T>
          <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <View><T v="small">YOU BURN</T><T v="h3">~{Math.round(e.burnDay).toLocaleString()}</T></View>
            <View><T v="small">{e.eaten < e.target ? 'YOU PLAN TO EAT' : 'YOU ATE'}</T><T v="h3">{Math.round(Math.max(e.eaten, e.target)).toLocaleString()}</T></View>
            <View style={{ alignItems: 'flex-end' }}><T v="small">RIGHT NOW</T><T v="h3">{e.soFar < 0 ? '−' : '+'}{Math.abs(Math.round(e.soFar))}</T></View>
          </Row>
          <Pressable onPress={() => setShowBurn(!showBurn)} hitSlop={6}>
            <T v="small" color={c.accent}>{showBurn ? 'Hide' : 'Where does ~' + Math.round(e.burnDay).toLocaleString() + ' kcal burn come from?'}</T>
          </Pressable>
          {showBurn && (
            <View style={{ gap: 2 }}>
              <Row style={{ justifyContent: 'space-between' }}><T v="small">Resting (heart, brain, organs, breathing)</T><T v="small">{Math.round(e.rest)}</T></Row>
              <Row style={{ justifyContent: 'space-between' }}><T v="small">Daily movement ({e.activityLabel.toLowerCase()})</T><T v="small">+{Math.round(e.movement)}</T></Row>
              <Row style={{ justifyContent: 'space-between' }}><T v="small">Training logged today</T><T v="small">+{Math.round(e.exercise)}</T></Row>
              <T v="small" color={c.muted}>Estimate (Mifflin-St Jeor). Your weight trend over 2-3 weeks shows if it fits you.</T>
            </View>
          )}
        </Card>
      ) : (
        <Card onPress={() => router.push('/onboarding')}><T v="h3">Finish your profile</T><T v="muted">Add height, age and weight to see your daily deficit and forecast.</T></Card>
      )}

      <Card>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Steps" value={d.steps == null ? '—' : d.steps.toLocaleString()} sub={`goal ${goals.steps.toLocaleString()}`} />
          <Stat label="Run today" value={fmtDist(d.runDist, units, 1)} />
          <Stat label="Workout" value={d.gymDone ? 'Done ✓' : '—'} color={d.gymDone ? c.good : undefined} />
        </Row>
        <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
          {d.week.map((x) => (
            <View key={x.day} style={{ alignItems: 'center', gap: 4 }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: x.run || x.gym ? c.accent : c.surface2 }}>
                {x.gym ? <Icon name="barbell" size={14} color={c.accentText} /> : x.run ? <Icon name="walk" size={14} color={c.accentText} /> : null}
              </View>
              <T v="small">{'SMTWTFS'[new Date(x.day).getDay()]}</T>
            </View>
          ))}
        </Row>
        <T v="small">This week: {round(distOut(d.weekKm, units), 1)}/{round(distOut(goals.weeklyRunKm * 1000, units), 1)} {units.distance} · {d.weekGym}/{goals.weeklyGym} gym</T>
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="small">WATER</T>
          <T v="small">{Math.round(d.water)} / {goals.waterMl} ml</T>
        </Row>
        <Bar value={d.water} max={goals.waterMl} color={c.protein} />
        <Row>
          {[250, 500].map((ml) => (
            <Btn key={ml} small kind="secondary" icon="water-outline" title={`+${ml}`} onPress={() => addWater(ml, today).then(reload)} style={{ flex: 1 }} />
          ))}
          <Btn small kind="ghost" icon="arrow-undo-outline" title="" onPress={() => undoWater(today).then(reload)} />
        </Row>
      </Card>

      <Card onPress={() => router.push('/body')}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="small">WEIGHT</T>
          <Icon name="chevron-forward" size={16} color={c.muted} />
        </Row>
        <Row>
          <T v="big">{fmtWeight(d.weight, units)}</T>
          {wChange != null && <T v="muted">{wChange > 0 ? '▲' : '▼'} {Math.abs(round(weightOut(wChange, units), 1))} {units.weight} · 60 d trend</T>}
        </Row>
        {d.weights.length > 1 && (
          <LineChart points={d.weights.map((w) => ({ x: w.recorded_at, y: weightOut(w.value, units) }))} trend={tl.map((p) => ({ x: p.x, y: weightOut(p.y, units) }))} height={90} />
        )}
        {d.weight == null && <T v="muted">Tap to log your first weigh-in.</T>}
      </Card>
    </Screen>
  );
}
