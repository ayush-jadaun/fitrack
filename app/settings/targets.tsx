import { router } from 'expo-router';
import { useSettings, type Settings } from '@/hooks/useSettings';
import { NumField } from '@/components/fields';
import { Btn, Card, Row, Screen, Segmented, T } from '@/components/ui';
import { lengthIn, lengthOut, round } from '@/utils/units';

export default function TargetsSettings() {
  const s = useSettings();
  const { goals, profile, units } = s;
  const setGoal = (k: keyof Settings['goals']) => (n: number | null) => n != null && n >= 0 && s.update({ goals: { ...goals, [k]: n } });

  return (
    <Screen>
      <Card>
        <T v="small">NUTRITION / DAY</T>
        <Row><NumField label="Calories" value={goals.kcal} onCommit={setGoal('kcal')} /><NumField label="Protein g" value={goals.protein} onCommit={setGoal('protein')} /></Row>
        <Row><NumField label="Carbs g" value={goals.carbs} onCommit={setGoal('carbs')} /><NumField label="Fat g" value={goals.fat} onCommit={setGoal('fat')} /><NumField label="Fibre g" value={goals.fibre} onCommit={setGoal('fibre')} /></Row>
        <NumField label="Water ml" value={goals.waterMl} onCommit={setGoal('waterMl')} />
      </Card>
      <Card>
        <T v="small">ACTIVITY</T>
        <Row><NumField label="Steps / day" value={goals.steps} onCommit={setGoal('steps')} /><NumField label="Gym / week" value={goals.weeklyGym} onCommit={setGoal('weeklyGym')} /></Row>
        <NumField label="Running km / week" value={goals.weeklyRunKm} onCommit={setGoal('weeklyRunKm')} />
      </Card>
      <Card>
        <T v="small">PROFILE</T>
        <Row>
          <NumField label={`Height ${units.length}`} value={profile.heightCm ? round(lengthOut(profile.heightCm, units), 1) : null}
            onCommit={(n) => s.update({ profile: { ...profile, heightCm: n ? lengthIn(n, units) : null } })} />
          <NumField label="Birth year" value={profile.birthYear} onCommit={(n) => s.update({ profile: { ...profile, birthYear: n ? Math.round(n) : null } })} />
        </Row>
        <Segmented value={profile.sex ?? 'unset'} onChange={(v) => s.update({ profile: { ...profile, sex: v === 'unset' ? null : v } })}
          options={[{ key: 'male', label: 'Male' }, { key: 'female', label: 'Female' }, { key: 'unset', label: 'Not set' }]} />
      </Card>
      <Btn kind="secondary" icon="calculator-outline" title="Recalculate from scratch" onPress={() => router.push('/onboarding')} />
      <T v="small" style={{ textAlign: 'center' }}>Exercise calories are shown separately and never added to your food budget.</T>
    </Screen>
  );
}
