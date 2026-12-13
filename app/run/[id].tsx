import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router, useLocalSearchParams } from 'expo-router';
import { deleteRun, getRun, runPRs, setRunNotes } from '@/database/repositories/runs';
import { loadRawPoints } from '@/features/running/tracker';
import { processRun, prEligible } from '@/features/running/gps';
import { exportGpx } from '@/features/running/gpx';
import { RouteMap } from '@/components/RouteMap';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Card, Icon, Input, Row, Screen, Section, Stat, T, Loading } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { haptic } from '@/components/motion';
import { distUnitM, fmtDist, fmtDuration, fmtPace } from '@/utils/units';

const MODE: Record<string, string> = { run: 'Run', walk: 'Walk', treadmill: 'Treadmill run', indoor_walk: 'Indoor walk' };

export default function RunDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const units = useSettings((s) => s.units);
  const [notes, setNotes] = useState<string | null>(null);
  const { data } = useQuery(async () => {
    const run = await getRun(id);
    if (!run) return null;
    const raw = await loadRawPoints(id);
    // splits are recomputed from raw samples in the user's unit (km or mi)
    const s = raw.length ? processRun(raw, distUnitM(units)) : null;
    // which records does this run currently hold?
    const all = await runPRs();
    const LABEL: Record<number, string> = { 1000: '1 km', 3000: '3 km', 5000: '5 km', 10000: '10 km', 21097.5: 'half marathon', 42195: 'marathon' };
    const prs = Object.entries(all.efforts).filter(([, e]) => e.runId === id).map(([d]) => LABEL[Number(d)] ?? `${d} m`);
    if (all.longest?.runId === id) prs.push('longest run');
    return { run, prs, splits: s?.splits ?? [], route: (run.route ? JSON.parse(run.route) : []) as [number, number][] };
  }, [id, units.distance]);

  if (data === null) return <Screen><T v="muted">Activity not found.</T></Screen>;
  if (!data) return <Loading />;
  const { run, splits, route } = data;
  const fastest = splits.length ? Math.min(...splits.filter((s) => s.distance_m > distUnitM(units) * 0.9).map((s) => s.pace)) : null;

  const prs = data.prs;
  return (
    <FormScreen footer={
      <View style={{ flex: 1 }}>
        <Btn title="Share run" icon="share-social" onPress={() => router.push({ pathname: '/run/card', params: { id: run.id } })} />
      </View>
    }>
      {/* map hero, then the headline number (Runna / Nike Run Club pattern) */}
      {route.length > 1 && <RouteMap route={route} height={300} />}
      <View>
        <T v="h1">{MODE[run.mode] ?? run.mode}</T>
        <T v="muted">{new Date(run.start_time).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</T>
      </View>
      <View>
        <T v="huge">{((run.distance_m ?? 0) / distUnitM(units)).toFixed(2)}</T>
        <T v="muted">{units.distance === 'km' ? 'Kilometres' : 'Miles'}</T>
      </View>
      {prs.length > 0 && (
        <Card accent style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name="trophy" color={c.warn} size={26} />
          <View style={{ flex: 1 }}>
            <T v="h3">Personal record!</T>
            <T v="small">Fastest {prs.join(', ')} so far</T>
          </View>
        </Card>
      )}
      <Card>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Time" value={fmtDuration(run.duration_s)} />
          <Stat label="Avg pace" value={fmtPace(run.avg_pace, units).split(' ')[0]} sub={`/${units.distance}`} />
          <Stat label="Calories" value={`${Math.round(run.calories ?? 0)}`} sub="est." />
        </Row>
        <Row style={{ flexWrap: 'wrap', marginTop: 8 }}>
          <Stat label="Best pace" value={fmtPace(run.best_pace, units).split(' ')[0]} sub={`/${units.distance}`} />
          <Stat label="Elev gain" value={run.elev_gain_m != null ? `${Math.round(run.elev_gain_m)} m` : '—'} sub={run.elev_gain_m == null && route.length ? 'GPS unreliable' : undefined} />
          <Stat label="Moving" value={fmtDuration(run.moving_s)} sub={`elapsed ${fmtDuration(run.end_time ? (run.end_time - run.start_time) / 1000 : null)}`} />
        </Row>
      </Card>
      {run.gps_quality != null && (
        <T v="small">GPS quality {Math.round(run.gps_quality * 100)}%{prEligible(run) ? '' : ' · not counted for records'}</T>
      )}

      {splits.length > 0 && (
        <Section title={`Splits (${units.distance})`}>
          {splits.map((s) => (
            <Row key={s.index} style={{ paddingVertical: 4 }}>
              <T v="muted" style={{ width: 28 }}>{s.index}</T>
              <View style={{ flex: 1, height: 8, backgroundColor: c.surface, borderRadius: 4 }}>
                <View style={{ width: `${Math.min(100, ((fastest ?? s.pace) / s.pace) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: s.pace === fastest ? c.accent : c.muted }} />
              </View>
              <T style={{ width: 92, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                {s.distance_m < distUnitM(units) * 0.98 ? `${(s.distance_m / distUnitM(units)).toFixed(2)} · ` : ''}{fmtPace(s.pace, units).split(' ')[0]}
              </T>
            </Row>
          ))}
        </Section>
      )}

      <Section title="Notes">
        <Input
          multiline
          placeholder="How did it feel?"
          value={notes ?? run.notes ?? ''}
          onChangeText={setNotes}
          onBlur={() => notes != null && setRunNotes(run.id, notes)}
          style={{ minHeight: 70 }}
        />
      </Section>

      <Row>
        {route.length > 1 && <Btn title="Export GPX" icon="share-outline" kind="secondary" onPress={() => exportGpx(run).catch((e) => Alert.alert('Export failed', String(e)))} style={{ flex: 1 }} />}
        <Btn title="Delete" icon="trash-outline" kind="ghost" onPress={() => Alert.alert('Delete activity?', 'This cannot be undone.', [
          { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { haptic.heavy(); await deleteRun(run.id); router.back(); } },
        ])} />
      </Row>
    </FormScreen>
  );
}
