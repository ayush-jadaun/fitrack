import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import { DAY_MS, dayKey } from '@/database/db';
import { proteinMet, type DayActivity } from '@/features/analytics/summary';
import { useColors } from './theme';
import { Row, Segmented, Stat, T } from './ui';

export type HeatMetric = 'training' | 'gym' | 'run' | 'protein';

/** Level 0-4 per day for the chosen metric. Thresholds are fixed so colours mean the same thing every week. */
function level(d: DayActivity | undefined, m: HeatMetric, proteinGoal: number) {
  if (!d) return 0;
  const steps = (v: number, t: [number, number, number, number]) => (v <= 0 ? 0 : v < t[0] ? 1 : v < t[1] ? 2 : v < t[2] ? 3 : 4);
  switch (m) {
    case 'training': return steps(d.gymMin + d.runMin, [20, 45, 75, 1e9]);
    case 'gym': return steps(d.gymMin, [20, 45, 75, 1e9]);
    case 'run': return steps(d.runKm, [3, 6, 10, 1e9]);
    case 'protein': return d.protein <= 0 ? 0 : proteinMet(d.protein, proteinGoal) ? 4 : steps(d.protein / proteinGoal, [0.5, 0.8, 1, 1e9]);
  }
}

const LEGEND: Record<HeatMetric, string> = {
  training: 'Minutes trained (gym + run)',
  gym: 'Gym minutes',
  run: 'Distance run',
  protein: 'Protein vs daily target (darkest = hit, within 10 g counts)',
};

/** GitHub-style contribution grid: columns are weeks (Mon-Sun), newest on the right. */
export function Heatmap({ byDay, from, days, proteinGoal, streaks }: {
  byDay: Map<string, DayActivity>; from: number; days: number; proteinGoal: number;
  streaks: { current: number; longest: number; total: number };
}) {
  const c = useColors();
  const [metric, setMetric] = useState<HeatMetric>('training');
  const [w, setW] = useState(0);
  const shades = [c.surface2, `${c.accent}40`, `${c.accent}80`, `${c.accent}C0`, c.accent];

  // align first column to a Monday
  const start = new Date(from);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const totalDays = Math.round((Date.now() - start.getTime()) / DAY_MS) + 1;
  const weeks = Math.ceil(totalDays / 7);
  const labelW = 18, top = 14;
  const cell = w ? Math.max(6, Math.floor((w - labelW) / weeks) - 2) : 0;
  const gap = 2;

  const cells: { x: number; y: number; l: number; future: boolean }[] = [];
  const months: { x: number; label: string }[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const t = start.getTime() + i * DAY_MS;
    const dt = new Date(t);
    const col = Math.floor(i / 7), row = i % 7;
    const x = labelW + col * (cell + gap), y = top + row * (cell + gap);
    if (row === 0 && dt.getDate() <= 7) months.push({ x, label: dt.toLocaleDateString([], { month: 'short' }) });
    cells.push({ x, y, l: t < from ? -1 : level(byDay.get(dayKey(t)), metric, proteinGoal), future: t > Date.now() });
  }

  return (
    <View style={{ gap: 10 }}>
      <Segmented value={metric} onChange={setMetric} options={[
        { key: 'training', label: 'Training' }, { key: 'gym', label: 'Gym' }, { key: 'run', label: 'Run' }, { key: 'protein', label: 'Protein' },
      ]} />
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: top + 7 * (cell + gap) + 2 }}>
        {w > 0 && (
          <Svg width={w} height={top + 7 * (cell + gap) + 2}>
            {months.map((m, i) => <SvgText key={i} x={m.x} y={10} fill={c.muted} fontSize={9}>{m.label}</SvgText>)}
            {['M', '', 'W', '', 'F', '', ''].map((d, i) => d ? <SvgText key={d} x={0} y={top + i * (cell + gap) + cell - 1} fill={c.muted} fontSize={9}>{d}</SvgText> : null)}
            {cells.map((x, i) => x.future || x.l < 0 ? null : (
              <Rect key={i} x={x.x} y={x.y} width={cell} height={cell} rx={2} fill={shades[x.l]} />
            ))}
          </Svg>
        )}
      </View>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="small">{LEGEND[metric]}</T>
        <Row gap={3}>
          <T v="small">Less</T>
          {shades.map((s, i) => <View key={i} style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: s }} />)}
          <T v="small">More</T>
        </Row>
      </Row>
      <Row>
        <Stat label="Streak" value={`${streaks.current} d`} color={streaks.current ? c.accent : undefined} />
        <Stat label="Best" value={`${streaks.longest} d`} />
        <Stat label="Active days" value={`${streaks.total}`} sub={`last ${Math.round(days / 30)} months`} />
      </Row>
    </View>
  );
}
