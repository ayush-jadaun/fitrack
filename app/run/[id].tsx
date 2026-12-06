import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { deleteRun, getRun, setRunNotes } from '@/database/repositories/runs';
import { loadRawPoints } from '@/features/running/tracker';
import { processRun, prEligible } from '@/features/running/gps';
import { exportGpx } from '@/features/running/gpx';
import { RouteMap } from '@/components/RouteMap';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Input, Row, Screen, Section, Stat, T } from '@/components/ui';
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
    return { run, splits: s?.splits ?? [], route: (run.route ? JSON.parse(run.route) : []) as [number, number][] };
  }, [id, units.distance]);

  if (data === null) return <Screen><T v="muted">Activity not found.</T></Screen>;
  if (!data) return <Screen><T v="muted">Loading…</T></Screen>;
  const { run, splits, route } = data;
  const fastest = splits.length ? Math.min(...splits.filter((s) => s.distance_m > distUnitM(units) * 0.9).map((s) => s.pace)) : null;

  return (
    <Screen>
      <View>
        <T v="h1">{MODE[run.mode] ?? run.mode}</T>
        <T v="muted">{new Date(run.start_time).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}</T>
      </View>
      {route.length > 1 && <RouteMap route={route} />}
      <Row style={{ flexWrap: 'wrap' }}>
        <Stat label="Distance" value={fmtDist(run.distance_m, units)} />
        <Stat label="Time" value={fmtDuration(run.duration_s)} />
        <Stat label="Avg pace" value={fmtPace(run.avg_pace, units)} />
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        <Stat label="Moving" value={fmtDuration(run.moving_s)} />
        <Stat label="Elapsed" value={fmtDuration(run.end_time ? (run.end_time - run.start_time) / 1000 : null)} />
        <Stat label="Best pace" value={fmtPace(run.best_pace, units)} />
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        <Stat label="Avg speed" value={run.moving_s && run.distance_m ? `${((run.distance_m / run.moving_s) * 3.6 * (units.distance === 'mi' ? 0.621371 : 1)).toFixed(1)} ${units.distance}/h` : '—'} />
        <Stat label="Elev gain" value={run.elev_gain_m != null ? `${Math.round(run.elev_gain_m)} m` : 'n/a'} sub={run.elev_gain_m == null && route.length ? 'GPS altitude unreliable' : undefined} />
        <Stat label="Calories" value={`${Math.round(run.calories ?? 0)}`} sub="estimated" />
      </Row>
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

      <Btn title="Create share card" icon="image-outline" onPress={() => router.push({ pathname: '/run/card', params: { id: run.id } })} />
      <Row>
        {route.length > 1 && <Btn title="Export GPX" icon="share-outline" kind="secondary" onPress={() => exportGpx(run).catch((e) => Alert.alert('Export failed', String(e)))} style={{ flex: 1 }} />}
        <Btn title="Delete" icon="trash-outline" kind="ghost" onPress={() => Alert.alert('Delete activity?', 'This cannot be undone.', [
          { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: async () => { await deleteRun(run.id); router.back(); } },
        ])} />
      </Row>
    </Screen>
  );
}
