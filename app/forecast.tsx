import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { buildForecast } from '@/features/profile/energy';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Card, Icon, Row, Screen, Segmented, T } from '@/components/ui';
import { round, weightOut } from '@/utils/units';

export default function Forecast() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const [scenario, setScenario] = useState<'now' | 'plan'>('now');
  const [h, setH] = useState(1); // index into 4/8/12 weeks
  const { data } = useQuery(() => buildForecast(28));

  if (data === undefined) return <Screen><T v="muted">Crunching your data…</T></Screen>;
  if (data === null) {
    return (
      <Screen>
        <Card><T v="h2">Need your profile first</T><T v="muted">Set height, age and weight so we can estimate your burn.</T></Card>
        <Btn title="Set up profile" onPress={() => router.push('/onboarding')} />
      </Screen>
    );
  }

  const enough = data.current && data.loggedDays >= 5;
  const sc = scenario === 'now' && enough ? data.current! : data.plan;
  const f = sc[h];
  const kg = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(round(weightOut(x, units), 1))} ${units.weight}`;

  const Big = ({ label, value, color, icon }: { label: string; value: string; color: string; icon: 'flame' | 'barbell' | 'scale' }) => (
    <Card style={{ flex: 1, alignItems: 'center', paddingVertical: 18 }}>
      <Icon name={icon} color={color} size={22} />
      <T v="h1" color={color}>{value}</T>
      <T v="small">{label}</T>
    </Card>
  );

  return (
    <Screen>
      <Segmented value={scenario} onChange={setScenario} options={[{ key: 'now', label: 'If I keep going like this' }, { key: 'plan', label: 'If I hit my targets' }]} />
      {scenario === 'now' && !enough && (
        <Card><T v="muted">Log food for at least 5 full days to see your real-data forecast ({data.loggedDays} so far). Showing your target plan instead.</T></Card>
      )}
      <Segmented value={`${h}`} onChange={(v) => setH(Number(v))} options={[{ key: '0', label: '4 weeks' }, { key: '1', label: '8 weeks' }, { key: '2', label: '12 weeks' }]} />

      <Row style={{ alignItems: 'stretch' }}>
        <Big label="Fat" value={kg(f.fatKg)} color={f.fatKg <= 0 ? c.good : c.carbs} icon="flame" />
        <Big label="Muscle" value={kg(f.muscleKg)} color={c.protein} icon="barbell" />
      </Row>
      <Card style={{ alignItems: 'center' }}>
        <T v="small">SCALE WEIGHT IN {f.weeks} WEEKS</T>
        <T v="big">{round(weightOut(data.weightKg + f.weightKg, units), 1)} {units.weight}</T>
        <T v="muted">{kg(f.weightKg)} from today</T>
      </Card>

      {data.trendKgPerWeek != null && (
        <Card>
          <Row gap={8}><Icon name="analytics-outline" color={c.accent} /><T v="h3">Reality check: your scale</T></Row>
          <T v="muted">
            Your weight trend is {kg(data.trendKgPerWeek)}/week. At that rate: {kg(data.trendKgPerWeek * f.weeks)} in {f.weeks} weeks.
          </T>
        </Card>
      )}

      <Card>
        <T v="small">BASED ON THE LAST {data.days} DAYS</T>
        {scenario === 'now' && enough ? (<>
          <T>Eating ~{Math.round(data.avgIntake!)} kcal vs burning ~{Math.round(data.burn)} kcal → <T color={data.avgIntake! < data.burn ? c.good : c.carbs}>{Math.round(Math.abs(data.avgIntake! - data.burn))} kcal {data.avgIntake! < data.burn ? 'deficit' : 'surplus'}</T>/day</T>
          <T>Protein {(data.avgProtein! / data.weightKg).toFixed(1)} g/kg · Gym {data.gymPerWeek.toFixed(1)}×/week</T>
          <T v="small">{data.loggedDays} days with full food logs</T>
        </>) : <T>Your calorie and protein targets, with your planned training.</T>}
        {f.limits.map((l) => <Row key={l} gap={6}><Icon name="alert-circle-outline" size={16} color={c.warn} /><T v="small" style={{ flex: 1 }}>{l}</T></Row>)}
      </Card>
      <T v="small" style={{ textAlign: 'center' }}>Estimate from energy balance (7700 kcal ≈ 1 kg fat) and typical muscle-gain rates for your training age. Real bodies vary; trust your scale trend over time.</T>
    </Screen>
  );
}
