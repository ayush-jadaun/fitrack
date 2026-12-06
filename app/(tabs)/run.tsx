import { useState } from 'react';
import { Alert, Linking } from 'react-native';
import { router } from 'expo-router';
import { getActiveRun, startRun, requestPermissions, checkPermissions } from '@/features/running/tracker';
import { listRuns, runPRs } from '@/database/repositories/runs';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Empty, Item, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { fmtDist, fmtDuration, fmtPace } from '@/utils/units';

const PR_LABELS: Record<number, string> = { 1000: '1 km', 3000: '3 km', 5000: '5 km', 10000: '10 km', 21097.5: 'Half marathon', 42195: 'Marathon' };
const modeIcon = (m: string) => (m === 'walk' || m === 'indoor_walk' ? 'footsteps-outline' : m === 'treadmill' ? 'speedometer-outline' : 'walk-outline') as 'walk-outline';

export default function RunTab() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const [mode, setMode] = useState<'run' | 'walk'>('run');
  const [busy, setBusy] = useState(false);
  const { data } = useQuery(async () => {
    const [active, runs, prs, perm] = await Promise.all([getActiveRun(), listRuns(), runPRs(), checkPermissions()]);
    return { active, runs, prs, perm };
  });

  async function start() {
    setBusy(true);
    try {
      const p = await requestPermissions();
      if (!p.servicesOn) return Alert.alert('Location is off', 'Turn on location services to record a route.');
      if (!p.foreground) {
        return Alert.alert('Location needed', 'FitOS needs location access to record your route. It never leaves your phone.', [
          { text: 'Cancel' }, { text: 'Open settings', onPress: () => Linking.openSettings() },
        ]);
      }
      if (!p.background) {
        const go = await new Promise<boolean>((res) => Alert.alert(
          'Background location is off',
          'Without "Allow all the time" (Android) or "Always" (iOS), recording may stop when the screen locks. Keep the app open, or enable it in settings.',
          [{ text: 'Open settings', onPress: () => { Linking.openSettings(); res(false); } }, { text: 'Record anyway', onPress: () => res(true) }],
        ));
        if (!go) return;
      }
      await startRun(mode);
      router.push('/run/active');
    } catch (e) {
      Alert.alert('Could not start GPS', String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      {data?.active ? (
        <Btn title="Recording in progress: return" icon="radio-button-on" kind="danger" onPress={() => router.push('/run/active')} />
      ) : (
        <>
          <Segmented value={mode} onChange={setMode} options={[{ key: 'run', label: 'Outdoor run' }, { key: 'walk', label: 'Walk' }]} />
          <Btn title={busy ? 'Starting GPS…' : 'Start'} icon="play" onPress={start} disabled={busy} style={{ paddingVertical: 22 }} />
          {data && (!data.perm.background) && (
            <T v="muted">
              Tip: allow background location ("All the time" / "Always") and disable battery optimisation for FitOS so runs keep recording with the screen locked.
            </T>
          )}
          <Btn title="Treadmill / indoor (manual entry)" icon="create-outline" kind="secondary" onPress={() => router.push('/run/manual')} />
        </>
      )}

      <Section title="Personal records">
        {data && Object.keys(data.prs.efforts).length === 0 && !data.prs.longest && <Empty text="Records appear after runs with good GPS (1 km+)." />}
        {data && Object.entries(data.prs.efforts).map(([d, pr]) => (
          <Item key={d} icon="trophy-outline" iconColor={c.warn} title={PR_LABELS[Number(d)] ?? `${d} m`}
            sub={`${fmtPace((pr.seconds / Number(d)) * 1000, units)} · ${new Date(pr.date).toLocaleDateString()}`}
            right={<T v="h3">{fmtDuration(pr.seconds)}</T>} onPress={() => router.push(`/run/${pr.runId}`)} />
        ))}
        {data?.prs.longest && (
          <Item icon="ribbon-outline" iconColor={c.warn} title="Longest run" sub={new Date(data.prs.longest.date).toLocaleDateString()}
            right={<T v="h3">{fmtDist(data.prs.longest.distance_m, units)}</T>} onPress={() => router.push(`/run/${data.prs.longest!.runId}`)} />
        )}
      </Section>

      <Section title="History">
        {data?.runs.length === 0 && <Empty text="No activities yet." />}
        {data?.runs.map((r) => (
          <Item key={r.id} icon={modeIcon(r.mode)}
            title={`${fmtDist(r.distance_m, units)} · ${fmtDuration(r.duration_s)}`}
            sub={`${new Date(r.start_time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · ${fmtPace(r.avg_pace, units)}`}
            onPress={() => router.push(`/run/${r.id}`)} />
        ))}
      </Section>
    </Screen>
  );
}
