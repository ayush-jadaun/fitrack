import { memo, useMemo } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import type { Run } from '@/database/repositories/runs';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Card, Icon, T } from '@/components/ui';
import { RouteTrace } from '@/components/RouteTrace';
import { distOut, fmtDuration, fmtPace, round } from '@/utils/units';

/** One activity in a list (Run tab and the full history): route thumbnail, distance, date · time · pace. */
export const RunRow = memo(function RunRow({ r }: { r: Run }) {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const route = useMemo(() => (r.route ? JSON.parse(r.route) : []) as [number, number][], [r.route]);
  return (
    <Card onPress={() => router.push(`/run/${r.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {route.length > 1 ? <RouteTrace route={route} width={56} height={56} color={c.accent} glow={false} pad={8} />
          : <Icon name={r.mode.includes('walk') ? 'footsteps' : 'speedometer'} color={c.muted} />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="h3">{`${round(distOut(r.distance_m ?? 0, units), 2)} ${units.distance}`}</T>
        <T v="small" numberOfLines={1}>{new Date(r.start_time).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} · {fmtDuration(r.duration_s)} · {fmtPace(r.avg_pace, units)}</T>
      </View>
      <Icon name="chevron-forward" color={c.muted} />
    </Card>
  );
});
