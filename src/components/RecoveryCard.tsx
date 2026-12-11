import { View } from 'react-native';
import { recentHealth } from '@/services/health';
import { readiness } from '@/features/health/recovery';
import { dayKey } from '@/database/db';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from './theme';
import { CardSection, Info, Row, T } from './ui';

const hm = (m: number) => `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;

/** Sleep + recovery from a wearable (e.g. Gabit ring via Apple Health). Hidden until there's data. */
export function RecoveryCard() {
  const c = useColors();
  const { data } = useQuery(() => recentHealth(15));
  const today = data?.find((d) => d.day === dayKey());
  if (!data?.length || !today) return null;
  const r = readiness(
    { sleepMin: today.sleep_min, rhr: today.rhr, hrv: today.hrv },
    data.filter((d) => d.day !== today.day).map((d) => ({ sleepMin: d.sleep_min, rhr: d.rhr, hrv: d.hrv })),
  );
  const tone = r?.level === 'push' ? c.good : r?.level === 'easy' ? c.danger : c.warn;
  const label = r?.level === 'push' ? 'Recovered: push today' : r?.level === 'easy' ? 'Take it easy today' : 'Normal day';
  const stat = (k: string, v: string | null) => v && (
    <View style={{ flex: 1 }}><T v="small">{k}</T><T v="h3">{v}</T></View>
  );
  return (
    <CardSection title="Recovery" icon="moon-outline" right={<Info title="Recovery" text={'From your ring/watch via Apple Health.\n\nReadiness compares last night\'s HRV and resting heart rate with your own normal (previous days), plus how long you slept. Low HRV + higher resting HR + short sleep = go lighter (fewer sets, stop further from failure).'} />}>
      {r && (
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="h3" color={tone}>{label}</T>
          <T v="h3" color={tone}>{r.score}</T>
        </Row>
      )}
      {r && r.why.length > 0 && <T v="small">{r.why.join(' · ')}</T>}
      <Row>
        {stat('Sleep', today.sleep_min != null ? hm(today.sleep_min) : null)}
        {stat('Deep / REM', today.deep_min != null ? `${Math.round(today.deep_min)}m / ${Math.round(today.rem_min ?? 0)}m` : null)}
        {stat('Resting HR', today.rhr != null ? `${Math.round(today.rhr)} bpm` : null)}
        {stat('HRV', today.hrv != null ? `${Math.round(today.hrv)} ms` : null)}
      </Row>
      {!r && <T v="small">Readiness appears after 4+ days of ring data.</T>}
    </CardSection>
  );
}
