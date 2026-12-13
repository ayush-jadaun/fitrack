import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { deleteGoal, deleteGoalsFor, goalLadder, setGoalAchieved } from '@/database/repositories/workouts';
import { fmtSpan } from '@/features/workouts/goals';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Card, Loading, Row, Screen, T } from '@/components/ui';
import { Ring } from '@/components/charts';
import { Alert } from '@/components/Dialog';
import { GoalSheet } from '@/components/GoalSheet';
import { Button } from '@/components/nm/button';
import { celebrate, haptic } from '@/components/motion';
import { round, weightOut } from '@/utils/units';

const DAY = 86_400_000;
type Ladder = NonNullable<Awaited<ReturnType<typeof goalLadder>>>;

/** Session-best line, a dashed projection at the current pace, and one horizontal line per step. */
function GoalChart({ l, toU, unit }: { l: Ladder; toU: (kg: number) => number; unit: string }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const H = 190, padL = 8, padR = 52, padT = 12, padB = 22;
  const pts = l.sessions;
  const final = l.steps[l.steps.length - 1];
  const perWeek = l.steps.find((s) => s.p.perWeek != null)?.p.perWeek ?? null;
  const [now] = useState(() => Date.now());
  const last = pts[pts.length - 1];
  // projection: from the latest session along the trend, until the final step (capped at 6 months ahead)
  let projEnd: { t: number; w: number } | null = null;
  if (last && perWeek && perWeek > 0 && last.w < final.target_kg) {
    const weeks = Math.min(26, (final.target_kg - last.w) / perWeek);
    projEnd = { t: last.t + weeks * 7 * DAY, w: last.w + perWeek * weeks };
  }
  const deadlines = l.steps.map((s) => s.deadline).filter((d): d is number => !!d);
  const t0 = pts[0]?.t ?? now - 28 * DAY;
  const t1 = Math.max(now + 7 * DAY, projEnd?.t ?? 0, ...deadlines);
  const ys = [...pts.map((p) => p.w), ...l.steps.map((s) => s.target_kg)];
  const y0 = Math.max(0, Math.min(...ys) * 0.75), y1 = Math.max(...ys) * 1.08;
  const sx = (t: number) => padL + ((t - t0) / (t1 - t0 || 1)) * (w - padL - padR);
  const sy = (v: number) => padT + (1 - (v - y0) / (y1 - y0 || 1)) * (H - padT - padB);
  const nextId = l.steps.find((s) => s.p.status !== 'done')?.id;

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: H }}>
      {w > 0 && (
        <Svg width={w} height={H}>
          {l.steps.map((s) => {
            const done = s.p.status === 'done', isNext = s.id === nextId;
            const col = done ? c.good : isNext ? c.accent : c.muted;
            return (
              <G key={s.id}>
                <Line x1={padL} x2={w - padR} y1={sy(s.target_kg)} y2={sy(s.target_kg)} stroke={col} strokeWidth={isNext ? 1.5 : 1} strokeDasharray="5 5" opacity={isNext ? 1 : 0.6} />
                <SvgText x={w - padR + 6} y={sy(s.target_kg) + 4} fill={col} fontSize={11} fontWeight="700">{`${round(toU(s.target_kg), 1)} ${unit}`}</SvgText>
                {s.deadline && s.deadline >= t0 && <Circle cx={sx(s.deadline)} cy={sy(s.target_kg)} r={4} fill={c.bg} stroke={col} strokeWidth={2} />}
              </G>
            );
          })}
          {/* today */}
          <Line x1={sx(now)} x2={sx(now)} y1={padT} y2={H - padB} stroke={c.line} strokeWidth={1} />
          <SvgText x={sx(now)} y={H - 6} fill={c.muted} fontSize={10} textAnchor="middle">today</SvgText>
          {projEnd && last && (
            <Line x1={sx(last.t)} y1={sy(last.w)} x2={sx(projEnd.t)} y2={sy(projEnd.w)} stroke={c.protein} strokeWidth={2} strokeDasharray="3 5" />
          )}
          {pts.length > 1 && (
            <Path d={pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.t)},${sy(p.w)}`).join(' ')} stroke={c.accent} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
          )}
          {pts.map((p) => <Circle key={p.t} cx={sx(p.t)} cy={sy(p.w)} r={3.5} fill={c.accent} />)}
        </Svg>
      )}
    </View>
  );
}

export default function GoalDetail() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const { ex } = useLocalSearchParams<{ ex: string }>();
  const { data: l, reload } = useQuery(() => goalLadder(ex), [ex]);
  const [adding, setAdding] = useState(false);
  if (!l) return <Loading />;
  if (!l.steps.length) return <Screen><T v="muted">This goal has no steps.</T></Screen>;
  const toU = (kg: number) => weightOut(kg, units);
  const kg = (v: number) => `${round(toU(v), 1)} ${units.weight}`;
  const next = l.steps.find((s) => s.p.status !== 'done') ?? null;
  const reached = l.steps.filter((s) => s.p.status === 'done').length;
  const best = l.steps[0].p.best;

  const toggle = async (s: Ladder['steps'][number]) => {
    if (s.auto) return Alert.alert('Reached in a workout', `You lifted ${kg(s.target_kg)}${s.reps > 1 ? ` × ${s.reps}` : ''} on ${new Date(s.auto).toLocaleDateString()}, so this step stays ticked.`);
    if (s.achieved_at) { await setGoalAchieved(s.id, null); haptic.tap(); }
    else { await setGoalAchieved(s.id, +new Date()); celebrate(); }
    reload();
  };
  const remove = (s: Ladder['steps'][number]) => Alert.alert(`Delete the ${kg(s.target_kg)} step?`, undefined, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { await deleteGoal(s.id); if (l.steps.length === 1) router.back(); else reload(); } },
  ]);
  const status = (s: Ladder['steps'][number]) => {
    const p = s.p;
    if (p.status === 'done') return { color: c.good, text: `Reached ${new Date(p.achievedAt!).toLocaleDateString([], { day: 'numeric', month: 'short' })}${s.auto ? '' : ' · ticked by you'}` };
    if (p.status === 'overdue') return { color: c.danger, text: `Deadline passed ${fmtSpan(-p.daysLeft!)} ago` };
    const by = s.deadline ? `By ${new Date(s.deadline).toLocaleDateString([], { day: 'numeric', month: 'short' })} · ${fmtSpan(p.daysLeft!)} left` : 'No deadline';
    if (p.status === 'on-track') return { color: c.good, text: `${by} · on track (~${fmtSpan(p.etaDays!)})` };
    if (p.status === 'behind') return { color: c.warn, text: `${by} · needs ~${fmtSpan(p.etaDays!)} at this pace` };
    return { color: c.muted, text: by };
  };

  return (
    <Screen footer={
      <View style={{ flex: 1 }}>
        <Button size="lg" fullWidth onPress={() => setAdding(true)} iconLeft={<Ionicons name="add" size={20} color={c.accentText} />}>Add a step</Button>
      </View>
    }>
      <View style={{ gap: 2 }}>
        <T v="h1">{l.name}</T>
        <T v="muted">{`${reached} of ${l.steps.length} steps reached${l.reps > 1 ? ` · sets of ${l.reps}+ reps` : ''}`}</T>
      </View>

      {/* hero: the next step */}
      <Animated.View entering={FadeInDown.duration(300)}>
        <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 22 }}>
          {next ? (
            <>
              <Ring value={best} max={next.target_kg} size={170} stroke={13} label={best ? `${round(toU(best), 1)}` : '—'} sub={`of ${kg(next.target_kg)}`} />
              <T v="h3" color={status(next).color} style={{ textAlign: 'center' }}>{status(next).text}</T>
              {next.p.perWeek != null && next.p.perWeek > 0 && <T v="small">{`Gaining ~${round(toU(next.p.perWeek), 1)} ${units.weight} a week`}</T>}
            </>
          ) : (
            <>
              <Ionicons name="trophy" size={56} color={c.good} />
              <T v="h2">Every step reached</T>
              <T v="muted">{`Best ${kg(best)}. Time for the next one.`}</T>
            </>
          )}
        </Card>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(100).duration(300)}>
        <Card style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="h3">Progress</T>
            <Row gap={10}>
              <Row gap={4}><View style={{ width: 10, height: 3, backgroundColor: c.accent, borderRadius: 2 }} /><T v="small">best per session</T></Row>
              <Row gap={4}><View style={{ width: 10, height: 3, backgroundColor: c.protein, borderRadius: 2 }} /><T v="small">projected</T></Row>
            </Row>
          </Row>
          <GoalChart l={l} toU={toU} unit={units.weight} />
          {!l.sessions.length && <T v="small">Your steps and deadlines are drawn; log this exercise and your progress line appears.</T>}
        </Card>
      </Animated.View>

      {/* timeline: tap a circle to tick a step by hand */}
      <Animated.View entering={FadeInDown.delay(200).duration(300)}>
        <Card style={{ gap: 0 }}>
          <T v="h3" style={{ marginBottom: 6 }}>Steps</T>
          {l.steps.map((s, i) => {
            const done = s.p.status === 'done', isNext = s.id === next?.id, st = status(s);
            return (
              <Row key={s.id} gap={12} style={{ alignItems: 'flex-start' }}>
                <View style={{ alignItems: 'center' }}>
                  <Pressable onPress={() => toggle(s)} hitSlop={8} accessibilityLabel={done ? 'Untick step' : 'Mark step reached'}
                    style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginTop: 8,
                      backgroundColor: done ? c.good : 'transparent', borderWidth: 2, borderColor: done ? c.good : isNext ? c.accent : c.line }}>
                    {done && <Ionicons name="checkmark" size={18} color="#000" />}
                  </Pressable>
                  {i < l.steps.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 22, backgroundColor: done ? c.good : c.line }} />}
                </View>
                <Pressable onLongPress={() => remove(s)} style={{ flex: 1, paddingVertical: 10 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T v="h2" color={isNext ? c.accent : c.text}>{kg(s.target_kg)}</T>
                    {!done && <T v="small">{Math.round(s.p.pct * 100)}%</T>}
                  </Row>
                  <T v="small" color={st.color}>{st.text}</T>
                </Pressable>
              </Row>
            );
          })}
          <T v="small" style={{ marginTop: 8 }}>Tap a circle to tick a step yourself · hold a step to delete it</T>
        </Card>
      </Animated.View>

      <Button variant="outline" fullWidth onPress={() => router.push({ pathname: '/workout/exercise', params: { id: ex } })}
        iconLeft={<Ionicons name="stats-chart" size={16} color={c.text} />}>Exercise history</Button>
      <Button variant="ghost" fullWidth color={c.danger} iconLeft={<Ionicons name="trash-outline" size={18} color={c.danger} />}
        onPress={() => Alert.alert('Delete this goal?', `All ${l.steps.length} steps for ${l.name}.`, [
          { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteGoalsFor(ex); router.back(); } },
        ])}>Delete goal</Button>

      <GoalSheet exercise={adding ? { id: ex, name: l.name } : null} reps={l.reps} existing={l.steps.map((s) => round(toU(s.target_kg), 1))}
        onClose={(saved) => { setAdding(false); if (saved) reload(); }} />
    </Screen>
  );
}
