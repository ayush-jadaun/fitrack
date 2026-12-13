import { memo } from 'react';
import { router } from 'expo-router';
import type { StrengthItem } from '@/database/repositories/workouts';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Item, T } from '@/components/ui';
import { fmtWeight, round, weightOut } from '@/utils/units';

/** Gain since the first logged session (heaviest working set), in kg. */
export const gainOf = (e: StrengthItem) => (e.first_top != null && e.best > 0 ? e.best - e.first_top : 0);

/** One exercise in the strength list: best set, sessions, gain since the start. Tap opens its progress. */
export const StrengthRow = memo(function StrengthRow({ e }: { e: StrengthItem }) {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const g = gainOf(e);
  return (
    <Item icon="trending-up" title={e.name}
      sub={`${e.best > 0 ? `Best ${fmtWeight(e.best, units)} · ` : ''}${e.sessions} session${e.sessions === 1 ? '' : 's'}`}
      right={g > 0 ? <T v="small" color={c.good}>{`+${round(weightOut(g, units), 1)} ${units.weight}`}</T> : undefined}
      onPress={() => router.push({ pathname: '/workout/exercise', params: { id: e.id } })} />
  );
});
