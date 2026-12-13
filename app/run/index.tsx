import { useMemo, useState } from 'react';
import { haptic } from '@/components/motion';
import { Linking, Pressable, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router } from 'expo-router';
import { getActiveRun, startRun, requestPermissions, checkPermissions } from '@/features/running/tracker';
import { listRuns, runPRs, runsBetween } from '@/database/repositories/runs';
import { weekStart } from '@/features/analytics/summary';
import { DAY_MS } from '@/database/db';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { RouteTrace } from '@/components/RouteTrace';
import { Bar, Btn, Card, CardSection, Icon, Press, Row, Screen, Segmented, T } from '@/components/ui';
import { distOut, fmtDuration, fmtPace, round } from '@/utils/units';

const PR_TILES: { d: number; label: string }[] = [{ d: 1000, label: '1K' }, { d: 5000, label: '5K' }, { d: 10000, label: '10K' }, { d: 21097.5, label: 'Half' }];

export default function RunTab() {
  const c = useColors();
  const { units, goals } = useSettings();
  const [mode, setMode] = useState<'run' | 'walk'>('run');
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { data } = useQuery(async () => {
    const ws = weekStart();
    const [active, runs, prs, perm, week] = await Promise.all([getActiveRun(), listRuns(), runPRs(), checkPermissions(), runsBetween(ws, ws + 7 * DAY_MS)]);
    return { active, runs, prs, perm, week };
  });

  async function start() {
    setBusy(true);
    try {
      const p = await requestPermissions();
      if (!p.servicesOn) return haptic.error(), Alert.alert('Location is off', 'Turn on location services to record a route.');
      if (!p.foreground) {
        return Alert.alert('Location needed', 'Kaizen needs location access to record your route. It never leaves your phone.', [
          { text: 'Cancel' }, { text: 'Open settings', onPress: () => Linking.openSettings() },
        ]);
      }
      if (!p.background) {
        const go = await new Promise<boolean>((res) => Alert.alert(
          'Background location is off',
          'Without "Allow all the time", recording may stop when the screen locks. Keep the app open, or enable it in settings.',
          [{ text: 'Open settings', onPress: () => { Linking.openSettings(); res(false); } }, { text: 'Record anyway', onPress: () => res(true) }],
        ));
        if (!go) return;
      }
      await startRun(mode);
      haptic.success();
      router.push('/run/active');
    } catch (e) {
      haptic.error();
      Alert.alert('Could not start GPS', String(e));
    } finally {
      setBusy(false);
    }
  }

  const weekM = data?.week.reduce((s, r) => s + (r.distance_m ?? 0), 0) ?? 0;
  const weekRuns = data?.week.length ?? 0;
  const targetU = distOut(goals.weeklyRunKm * 1000, units);
  // parse each route once, not on every render
  const runs = useMemo(() => (data?.runs ?? []).map((r) => ({ r, route: (r.route ? JSON.parse(r.route) : []) as [number, number][] })), [data?.runs]);

  const last = runs[0];
  const footer = data?.active ? (
    <View style={{ flex: 1 }}>
      <Btn title="Return to recording" icon="radio-button-on" onPress={() => router.push('/run/active')} />
    </View>
  ) : (
    <View style={{ flex: 1, gap: 8 }}>
      <Segmented value={mode} onChange={(k) => { haptic.select(); setMode(k); }} options={[{ key: 'run', label: 'Run' }, { key: 'walk', label: 'Walk' }]} />
      <Btn title={busy ? 'Getting GPS…' : `Start ${mode}`} icon="play" disabled={busy} onPress={() => { haptic.heavy(); start(); }} />
    </View>
  );

  return (
    <Screen footer={footer}>
      {data && !data.active && !data.perm.background && (
        <Press onPress={() => Linking.openSettings()} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start', backgroundColor: `${c.warn}22`, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 }}>
          <Icon name="warning-outline" size={16} color={c.warn} />
          <T v="small" color={c.warn}>{'Allow location "All the time" for locked-screen runs'}</T>
        </Press>
      )}

      {/* last activity first: the number you look for, with its map */}
      {last ? (
        <Card onPress={() => router.push(`/run/${last.r.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="small">{`LAST ${last.r.mode.includes('walk') ? 'WALK' : 'RUN'} · ${new Date(last.r.start_time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}`}</T>
            <T v="big">{`${round(distOut(last.r.distance_m ?? 0, units), 2)}`}<T v="muted">{` ${units.distance}`}</T></T>
            <T v="small">{`${fmtDuration(last.r.duration_s)} · ${fmtPace(last.r.avg_pace, units)}`}</T>
          </View>
          {last.route.length > 1 && (
            <View style={{ width: 96, height: 96, borderRadius: 14, backgroundColor: c.surface2, overflow: 'hidden' }}>
              <RouteTrace route={last.route} width={96} height={96} color={c.accent} glow={false} pad={10} />
            </View>
          )}
        </Card>
      ) : data && (
        <Card style={{ alignItems: 'center', paddingVertical: 28, gap: 6 }}>
          <Icon name="map-outline" size={32} color={c.muted} />
          <T v="muted">Your runs and walks will show up here.</T>
        </Card>
      )}

      <CardSection title="This week" icon="calendar-outline">
        <Row style={{ alignItems: 'flex-end' }}>
          <T v="big">{round(distOut(weekM, units), 1)}</T>
          <T v="muted" style={{ marginBottom: 6 }}>/ {round(targetU, 0)} {units.distance} · {weekRuns} {weekRuns === 1 ? 'run' : 'runs'}</T>
        </Row>
        <Bar value={distOut(weekM, units)} max={targetU} />
      </CardSection>

      <CardSection title="Personal records" icon="trophy" color={c.warn}>
        <Row style={{ alignItems: 'stretch' }} gap={8}>
          {PR_TILES.map(({ d, label }) => {
            const pr = data?.prs.efforts[d];
            return (
              <Pressable key={d} disabled={!pr} onPress={() => pr && router.push(`/run/${pr.runId}`)}
                style={{ flex: 1, backgroundColor: c.surface2, borderRadius: 12, padding: 10, alignItems: 'center', gap: 2 }}>
                <T v="small" color={pr ? c.warn : c.muted}>{label}</T>
                <T v="h3">{pr ? fmtDuration(pr.seconds) : '—'}</T>
              </Pressable>
            );
          })}
        </Row>
        {data?.prs.longest
          ? <T v="small">Longest run: {round(distOut(data.prs.longest.distance_m, units), 2)} {units.distance}</T>
          : <T v="small">Records unlock after runs with good GPS (1 km+).</T>}
      </CardSection>

      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3">Activities</T>
        <Btn small kind="ghost" icon="create-outline" title="Add manually" onPress={() => router.push('/run/manual')} />
      </Row>
      {(showAll ? runs : runs.slice(1, 11)).map(({ r, route }) => (
        <Card key={r.id} onPress={() => router.push(`/run/${r.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {route.length > 1 ? <RouteTrace route={route} width={56} height={56} color={c.accent} glow={false} pad={8} />
              : <Icon name={r.mode.includes('walk') ? 'footsteps' : 'speedometer'} color={c.muted} />}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3">{`${round(distOut(r.distance_m ?? 0, units), 2)} ${units.distance}`}</T>
            <T v="small">{new Date(r.start_time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} · {fmtDuration(r.duration_s)} · {fmtPace(r.avg_pace, units)}</T>
          </View>
          <Icon name="chevron-forward" color={c.muted} />
        </Card>
      ))}
      {!showAll && runs.length > 11 && <Btn kind="ghost" title={`Show all ${runs.length}`} onPress={() => setShowAll(true)} />}
    </Screen>
  );
}
