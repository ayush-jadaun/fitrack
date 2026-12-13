import { memo } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { dayKey } from '@/database/db';
import { dayLogs, sumMacros } from '@/database/repositories/nutrition';
import { getPlan } from '@/database/repositories/workouts';
import { stepsOn } from '@/services/health';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '../theme';
import { Bar, Card, Icon, Row, T } from '../ui';

/** Fitness at a glance: calories left first, protein and today's training beside it. Tap for the full Fitness tab. */
export const FitnessTodayCard = memo(function FitnessTodayCard() {
  const c = useColors();
  const goals = useSettings((s) => s.goals);
  const { data } = useQuery(async () => {
    const today = dayKey();
    const [logs, plan, steps] = await Promise.all([dayLogs(today), getPlan(), stepsOn(today).catch(() => null)]);
    const dow = new Date().getDay();
    return { m: sumMacros(logs.map((l) => l.m)), planned: plan.length > 0, training: plan.filter((p) => p.dow === dow).map((p) => p.name), steps };
  });
  if (!data) return null;
  const left = Math.round(goals.kcal - data.m.kcal);
  // "Rest day" only means something when a weekly plan exists
  const sub = [data.training.length ? data.training.join(' + ') : data.planned ? 'Rest day' : null, data.steps != null ? `${data.steps.toLocaleString()} / ${goals.steps.toLocaleString()} steps` : null].filter(Boolean).join(' · ');
  return (
    <Card onPress={() => router.push('/fitness')} style={{ gap: 10 }} accessibilityLabel={`Fitness: ${left >= 0 ? `${left} kcal left` : `${-left} kcal over`}, ${Math.round(data.m.protein)} of ${goals.protein} g protein. ${sub}`}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Icon name="barbell" size={18} color={c.accent} /><T v="h3">Fitness</T></Row>
        <T v="small" numberOfLines={1} style={{ flexShrink: 1, marginLeft: 12 }}>{sub}</T>
      </Row>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <T v="h1" color={left >= 0 ? c.text : c.danger} style={{ fontVariant: ['tabular-nums'] }}>{left >= 0 ? left.toLocaleString() : `+${(-left).toLocaleString()}`}</T>
          <T v="small">{left >= 0 ? 'kcal left' : 'kcal over'}</T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T v="h3" color={c.protein} style={{ fontVariant: ['tabular-nums'] }}>{`${Math.round(data.m.protein)} / ${goals.protein} g`}</T>
          <T v="small">protein</T>
        </View>
      </Row>
      <Bar value={data.m.kcal} max={goals.kcal} />
    </Card>
  );
});
