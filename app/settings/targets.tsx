import { router } from 'expo-router';
import { latestValue } from '@/database/repositories/body';
import { weightGoalStatus } from '@/features/profile/weightGoal';
import { useQuery } from '@/hooks/useQuery';
import { Tag } from '@/components/nm/tag';
import { useSettings, type Settings } from '@/hooks/useSettings';
import { NumField } from '@/components/fields';
import { Btn, Group, Row, Screen, Segmented, T } from '@/components/ui';
import { useColors } from '@/components/theme';
import { lengthIn, lengthOut, round, weightIn, weightOut } from '@/utils/units';

const SPANS = [{ label: '8 wk', d: 56 }, { label: '12 wk', d: 84 }, { label: '3 mo', d: 91 }, { label: '4 mo', d: 122 }, { label: '6 mo', d: 182 }];

export default function TargetsSettings() {
  const s = useSettings();
  const { goals, profile, units } = s;
  const c = useColors();
  const { data: kg } = useQuery(() => latestValue('weight'));
  const wg = goals.weightGoal;
  const setWeightGoal = (targetKg: number | null, days?: number) => {
    if (targetKg == null || kg == null) return s.update({ goals: { ...goals, weightGoal: null } });
    const keep = wg && !days;
    s.update({ goals: { ...goals, weightGoal: {
      startKg: keep ? wg.startKg : kg, startAt: keep ? wg.startAt : Date.now(), targetKg,
      targetAt: days ? Date.now() + days * 86_400_000 : wg?.targetAt ?? Date.now() + 91 * 86_400_000,
    } } });
  };
  const st = wg && kg != null ? weightGoalStatus(wg, kg) : null;
  const setGoal = (k: Exclude<keyof Settings['goals'], 'weightGoal'>) => (n: number | null) => n != null && n >= 0 && s.update({ goals: { ...goals, [k]: n } });

  return (
    <Screen>
      <Group fields title="Weight goal">
        <NumField label={`Target weight ${units.weight}`} value={wg ? round(weightOut(wg.targetKg, units), 1) : null}
          onCommit={(n) => setWeightGoal(n ? weightIn(n, units) : null)} />
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {SPANS.map((p) => <Tag key={p.d} label={p.label} selected={!!wg && Math.abs((wg.targetAt - wg.startAt) / 86_400_000 - p.d) < 1} onPress={() => wg && setWeightGoal(wg.targetKg, p.d)} />)}
        </Row>
        {wg && st ? (
          <T v="small" color={st.fast ? c.warn : c.muted}>
            {`By ${new Date(wg.targetAt).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}: ${round(weightOut(st.perWeek ?? 0, units), 2)} ${units.weight}/week, about ${Math.round(st.deficitPerDay ?? 0)} kcal a day below your burn.${st.fast ? ' Faster than 1% of your weight a week: risks muscle loss. Consider a later date.' : ''}`}
          </T>
        ) : <T v="small">{kg == null ? 'Log your weight first.' : 'Enter a target weight, then pick when.'}</T>}
      </Group>
      <Group fields title="Nutrition per day">
        <Row><NumField label="Calories" value={goals.kcal} onCommit={setGoal('kcal')} /><NumField label="Protein g" value={goals.protein} onCommit={setGoal('protein')} /></Row>
        <Row><NumField label="Carbs g" value={goals.carbs} onCommit={setGoal('carbs')} /><NumField label="Fat g" value={goals.fat} onCommit={setGoal('fat')} /><NumField label="Fibre g" value={goals.fibre} onCommit={setGoal('fibre')} /></Row>
        <NumField label="Water ml" value={goals.waterMl} onCommit={setGoal('waterMl')} />
      </Group>
      <Group fields title="Activity">
        <Row><NumField label="Steps / day" value={goals.steps} onCommit={setGoal('steps')} /><NumField label="Gym / week" value={goals.weeklyGym} onCommit={setGoal('weeklyGym')} /></Row>
        <NumField label="Running km / week" value={goals.weeklyRunKm} onCommit={setGoal('weeklyRunKm')} />
      </Group>
      <Group fields title="Profile">
        <Row>
          <NumField label={`Height ${units.length}`} value={profile.heightCm ? round(lengthOut(profile.heightCm, units), 1) : null}
            onCommit={(n) => s.update({ profile: { ...profile, heightCm: n ? lengthIn(n, units) : null } })} />
          <NumField label="Birth year" value={profile.birthYear} onCommit={(n) => s.update({ profile: { ...profile, birthYear: n ? Math.round(n) : null } })} />
        </Row>
        <Segmented value={profile.sex ?? 'unset'} onChange={(v) => s.update({ profile: { ...profile, sex: v === 'unset' ? null : v } })}
          options={[{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }, { key: 'unset', label: 'Not set' }]} />
      </Group>
      {/* rare, and it replaces everything above: a quiet link, not a permanent CTA bar */}
      <Btn small kind="ghost" icon="calculator-outline" title="Recalculate from scratch" onPress={() => router.push('/onboarding')} />
    </Screen>
  );
}
