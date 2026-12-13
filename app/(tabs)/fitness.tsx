import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { DAY_MS, db, dayKey, startOfDay } from '@/database/db';
import { dailyTotals, dayLogs, sumMacros, waterTotal, addWater, undoWater } from '@/database/repositories/nutrition';
import { runsBetween } from '@/database/repositories/runs';
import { listWorkouts } from '@/database/repositories/workouts';
import { latestValue, series } from '@/database/repositories/body';
import { WeightGoalCard } from '@/components/WeightGoalCard';
import { RecoveryCard } from '@/components/RecoveryCard';
import { ModuleIcon } from '@/components/art/ModuleIcon';
import { weekStart } from '@/features/analytics/summary';
import { trendLine } from '@/features/body/trend';
import { todayEnergy } from '@/features/profile/energy';
import { stepsOn } from '@/services/health';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, Icon, Press, Row, Screen, T, Loading, Info } from '@/components/ui';
import { LineChart, Ring } from '@/components/charts';
import { celebrate, useCountUp } from '@/components/motion';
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

/** One macro as a slim labelled bar (Lifesum / Life Reset pattern): quieter than three ring cards. */
function MacroLine({ label, value, goal, color, met }: { label: string; value: number; goal: number; color: string; met: boolean }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Row gap={4} style={{ justifyContent: 'space-between' }}>
        <T v="small">{label}</T>
        {met && <Icon name="checkmark-circle" size={14} color={color} />}
      </Row>
      <Bar value={value} max={goal} color={color} />
      <T v="small" color={c.text}>{Math.round(value)}<T v="small"> / {goal} g</T></T>
    </View>
  );
}

/** Confetti once per goal per day, remembered across app restarts (local-only settings row). */
async function celebrateNew(keys: string[]) {
  const today = dayKey();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'celebrated'");
  const saved = row ? (JSON.parse(row.value) as { day: string; keys: string[] }) : { day: '', keys: [] };
  const done = saved.day === today ? saved.keys : [];
  const fresh = keys.filter((k) => !done.includes(k));
  if (!fresh.length) return;
  await db.runAsync("INSERT INTO settings (key, value) VALUES ('celebrated', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    JSON.stringify({ day: today, keys: [...done, ...fresh] }));
  celebrate();
}

export default function FitnessTab() {
  const c = useColors();
  const { goals, units } = useSettings();
  const { data: d, reload } = useQuery(loadToday);
  const leftAnim = useCountUp(d ? goals.kcal - d.m.kcal : 0);
  const met = d ? {
    kcal: kcalMet(d.m.kcal, goals.kcal), protein: proteinMet(d.m.protein, goals.protein),
    carbs: macroMet(d.m.carbs, goals.carbs), fat: macroMet(d.m.fat, goals.fat), water: waterMet(d.water, goals.waterMl),
  } : null;
  useEffect(() => {
    if (!met) return;
    const keys = (['kcal', 'protein', 'water'] as const).filter((k) => met[k]);
    if (keys.length) celebrateNew(keys);
  }, [met?.kcal, met?.protein, met?.water]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d || !met) return <Loading />;
  const today = dayKey();
  const left = goals.kcal - d.m.kcal;
  const tl = trendLine(d.weights);
  const wChange = tl.length > 1 ? tl[tl.length - 1].y - tl[0].y : null;
  const e = d.energy;
  const why = e ? [
    `Resting (heart, brain, organs): ${Math.round(e.rest)}`,
    ...(e.burnSource === 'ring'
      ? [`Active, measured by your ring/watch so far: +${Math.round(e.ringActive ?? 0)}`, 'Rest of today: estimated until the ring syncs again']
      : [`Daily movement (${e.activityLabel.toLowerCase()}): +${Math.round(e.movement)}`, `Training logged today: +${Math.round(e.exercise)}`]),
    `= burn ~${Math.round(e.burnDay).toLocaleString()} kcal. Eating ${Math.round(Math.max(e.eaten, e.target)).toLocaleString()} ends the day at ${e.tonight < 0 ? '−' : '+'}${Math.abs(Math.round(e.tonight))} kcal.`,
    '',
    'Below 0 = you burn more than you eat → fat loss. It\'s an estimate; your weight trend confirms it.',
  ].join('\n') : '';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Screen>
        {/* sections that used to be tabs */}
        <Row gap={8}>
          {([['nutrition', 'Food', 'food'], ['workout', 'Gym', 'gym'], ['run', 'Run', 'run'], ['progress', 'Progress', 'progress']] as const).map(([href, label, icon]) => (
            <Press key={href} onPress={() => router.push(`/${href}`)} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
              <ModuleIcon name={icon} size={22} focused />
              <T v="small" color={c.text}>{label}</T>
            </Press>
          ))}
        </Row>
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

        {/* hero: ONE number (kcal left), macros as slim bars, energy as one line */}
        <Card onPress={() => router.push('/nutrition')} style={{ gap: 18, paddingVertical: 22 }}>
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Ring value={d.m.kcal} max={goals.kcal} size={188} stroke={14}
              label={Math.abs(Math.round(leftAnim)).toLocaleString()} sub={met.kcal ? '✓ goal hit' : left >= 0 ? 'kcal left' : 'kcal over'} />
            <T v="small">{Math.round(d.m.kcal).toLocaleString()} eaten · {goals.kcal.toLocaleString()} target</T>
          </View>
          <Row gap={14} style={{ alignItems: 'flex-start' }}>
            <MacroLine label="Protein" value={d.m.protein} goal={goals.protein} color={c.protein} met={met.protein} />
            <MacroLine label="Carbs" value={d.m.carbs} goal={goals.carbs} color={c.carbs} met={met.carbs} />
            <MacroLine label="Fat" value={d.m.fat} goal={goals.fat} color={c.fat} met={met.fat} />
          </Row>
          {e ? (
            <Row style={{ justifyContent: 'space-between', borderTopWidth: 1, borderColor: c.line, paddingTop: 14 }}>
              <Row gap={6}>
                <Icon name="flame" size={16} color={e.tonight < 0 ? c.good : c.carbs} />
                <T v="small" color={c.text}>Net today <T v="small" color={e.tonight < 0 ? c.good : c.carbs}>{e.tonight < 0 ? '−' : '+'}{Math.abs(Math.round(e.tonight))} kcal</T></T>
                <Info title="Net energy today" text={why} size={15} />
              </Row>
              <Pressable onPress={() => router.push('/forecast')} hitSlop={12} accessibilityRole="link"><T v="small" color={c.accent}>Forecast ›</T></Pressable>
            </Row>
          ) : (
            <Pressable onPress={() => router.push('/onboarding')}><T v="small" color={c.accent}>Finish your profile to see your daily balance ›</T></Pressable>
          )}
        </Card>

        <WeightGoalCard currentKg={d.weight} />

        <RecoveryCard />

        <Row style={{ alignItems: 'stretch' }}>
          <Card style={{ flex: 1 }} onPress={() => router.push('/workout')}>
            <Icon name="barbell" color={d.gymDone ? c.good : c.muted} />
            <T v="h2">{d.gymDone ? 'Done' : '—'}</T>
            <T v="small" numberOfLines={1}>Gym · {d.weekGym}/{goals.weeklyGym} wk</T>
          </Card>
          <Card style={{ flex: 1 }} onPress={() => router.push('/run')}>
            <Icon name="walk" color={d.runDist ? c.good : c.muted} />
            <T v="h2">{round(distOut(d.runDist, units), 1)}<T v="small"> {units.distance}</T></T>
            <T v="small" numberOfLines={1}>{round(distOut(d.weekKm, units), 1)}/{round(distOut(goals.weeklyRunKm * 1000, units), 0)} {units.distance} wk</T>
          </Card>
          {/* no step source (no Health access): hide the tile instead of a permanent dash */}
          {d.steps != null && (
            <Card style={{ flex: 1 }}>
              <Icon name="footsteps" color={c.protein} />
              <T v="h2">{d.steps >= 1000 ? `${(d.steps / 1000).toFixed(1)}k` : d.steps}</T>
              <T v="small" numberOfLines={1}>Steps · {goals.steps / 1000}k</T>
            </Card>
          )}
        </Row>

        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={6}><Icon name="water" color={c.protein} size={18} /><T v="h3">{(d.water / 1000).toFixed(2)} L</T><T v="small">of {(goals.waterMl / 1000).toFixed(1)} L</T>{met.water && <Icon name="checkmark-circle" size={14} color={c.protein} />}</Row>
            <Row gap={4}>
              <Btn small kind="secondary" title="+250" onPress={() => addWater(250, today).then(reload)} />
              <Press onPress={() => undoWater(today).then(reload)} accessibilityLabel="Undo last water" hitSlop={8}
                style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="arrow-undo-outline" size={18} color={c.accent} />
              </Press>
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
            : <T v="small">Trend appears after a few weigh-ins</T>}
        </Card>
        {/* room for the quick-add button above the tab bar */}
        <View style={{ height: 96 }} />
      </Screen>
      <QuickAdd onChanged={reload} />
    </View>
  );
}
