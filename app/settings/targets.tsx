import { router } from 'expo-router';
import { latestValue } from '@/database/repositories/body';
import { weightGoalStatus } from '@/features/profile/weightGoal';
import { ACTIVITY, computeTargets, type Goal } from '@/features/profile/targets';
import { haptic } from '@/components/motion';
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
  // Your plan: maintenance from profile + latest weight, then one tap sets calories (and macros) to it or below it
  const age = profile.birthYear ? new Date().getFullYear() - profile.birthYear : null;
  const base = kg != null && profile.heightCm && age
    ? { sex: profile.sex, age, heightCm: profile.heightCm, weightKg: kg, activity: profile.activity, gymPerWeek: goals.weeklyGym, runKmPerWeek: goals.weeklyRunKm }
    : null;
  const maint = base ? computeTargets({ ...base, goal: 'maintain' }).tdee : null;
  const PLANS: { label: string; d: number; goal: Goal }[] = [
    { label: 'Maintain', d: 0, goal: 'maintain' }, { label: '−300', d: 300, goal: 'recomp' }, { label: '−500', d: 500, goal: 'lose' },
    { label: '−600', d: 600, goal: 'lose' }, { label: '−750', d: 750, goal: 'lose' }, { label: '+250', d: -250, goal: 'muscle' },
  ];
  const r50 = (n: number) => Math.round(n / 50) * 50;
  const applyPlan = (d: number, goal: Goal, activity = profile.activity) => {
    if (!base) return;
    haptic.select();
    const t = computeTargets({ ...base, activity, goal });
    const kcal = Math.max(base.sex === 'female' ? 1200 : 1500, r50(t.tdee - d));
    const fat = Math.round(Math.max(0.6 * base.weightKg, (kcal * 0.25) / 9) / 5) * 5;
    const carbs = Math.max(0, Math.round((kcal - t.protein * 4 - fat * 9) / 4 / 5) * 5);
    s.update({ profile: { ...profile, goal, activity }, goals: { ...goals, kcal, protein: t.protein, fat, carbs, fibre: Math.round((kcal / 1000) * 14) } });
  };
  const planOn = (d: number) => maint != null && Math.abs(goals.kcal - Math.max(1500, r50(maint - d))) < 26;
  const setGoal = (k: Exclude<keyof Settings['goals'], 'weightGoal'>) => (n: number | null) => n != null && n >= 0 && s.update({ goals: { ...goals, [k]: n } });

  return (
    <Screen>
      <Group fields title="Your plan">
        {maint == null ? (
          <T v="muted">Add your height, birth year and a weight (Body) to work out your maintenance.</T>
        ) : (
          <>
            <T v="big">{`${goals.kcal.toLocaleString()} kcal`}</T>
            <T v="small">{`Maintenance ≈ ${r50(maint).toLocaleString()} kcal · ${goals.kcal < maint - 25 ? `${r50(maint - goals.kcal)} below` : goals.kcal > maint + 25 ? `${r50(goals.kcal - maint)} above` : 'at maintenance'}`}</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {PLANS.map((pl) => <Tag key={pl.label} label={pl.label} selected={planOn(pl.d)} onPress={() => applyPlan(pl.d, pl.goal)} />)}
            </Row>
            <T v="small">DAILY ACTIVITY (outside workouts)</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {ACTIVITY.map((a) => (
                <Tag key={a.key} label={a.label} selected={profile.activity === a.key}
                  onPress={() => { const d = maint - goals.kcal; applyPlan(Math.round(d / 50) * 50, profile.goal, a.key); }} />
              ))}
            </Row>
          </>
        )}
      </Group>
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
