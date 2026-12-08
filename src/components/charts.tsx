import { useEffect, useState } from 'react';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { useColors } from './theme';
import { T } from './ui';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function Ring({ value, max, size = 120, stroke = 12, color, label, sub, labelColor }: {
  value: number; max: number; size?: number; stroke?: number; color?: string; label: string; sub?: string; labelColor?: string;
}) {
  const c = useColors();
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const over = max > 0 && value > max;
  const prog = useSharedValue(0);
  useEffect(() => { prog.value = withTiming(pct, { duration: 700, easing: Easing.out(Easing.cubic) }); }, [pct, prog]);
  const arcProps = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - prog.value) }));
  return (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surface2} strokeWidth={stroke} fill="none" />
          {/* skip the arc at 0%: a round line cap would otherwise draw a stray dot */}
          {pct > 0 && (
            <AnimatedCircle
              cx={size / 2} cy={size / 2} r={r} fill="none"
              stroke={over ? c.danger : color ?? c.accent} strokeWidth={stroke} strokeLinecap="round"
              strokeDasharray={`${circ} ${circ}`} animatedProps={arcProps}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          )}
        </Svg>
        {/* centre text scales with the ring so small rings stay tidy */}
        <T v={size < 50 ? 'small' : size < 80 ? 'h3' : size < 150 ? 'h2' : 'big'} color={labelColor}
          style={size < 50 ? { fontWeight: '700' } : size >= 150 ? { fontSize: 44, letterSpacing: -1 } : undefined}>{label}</T>
        {sub ? <T v="small">{sub}</T> : null}
      </View>
    </View>
  );
}

function useWidth() {
  const [w, setW] = useState(0);
  return { w, onLayout: (e: { nativeEvent: { layout: { width: number } } }) => setW(e.nativeEvent.layout.width) };
}

/** Line chart for trends. x is any monotonic number (e.g. epoch ms). */
export function LineChart({ points, height = 140, color, fmt = (n) => n.toFixed(1), trend }: {
  points: { x: number; y: number }[]; height?: number; color?: string; fmt?: (n: number) => string;
  trend?: { x: number; y: number }[]; // optional smoothed overlay
}) {
  const c = useColors();
  const { w, onLayout } = useWidth();
  if (points.length < 2) return <T v="muted">Not enough data yet.</T>;
  const all = trend ? points.concat(trend) : points;
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  let [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = 22;
  const sx = (x: number) => pad + ((x - x0) / (x1 - x0 || 1)) * (w - pad * 2);
  const sy = (y: number) => 8 + (1 - (y - y0) / (y1 - y0)) * (height - 28);
  const path = (ps: { x: number; y: number }[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x)},${sy(p.y)}`).join(' ');
  return (
    <View onLayout={onLayout} style={{ height }}>
      {w > 0 && (
        <Svg width={w} height={height}>
          <Line x1={pad} x2={w - pad} y1={sy(y0)} y2={sy(y0)} stroke={c.border} />
          <SvgText x={0} y={sy(y1) + 4} fill={c.muted} fontSize={10}>{fmt(y1)}</SvgText>
          <SvgText x={0} y={sy(y0) + 4} fill={c.muted} fontSize={10}>{fmt(y0)}</SvgText>
          <Path d={path(points)} stroke={trend ? c.muted : color ?? c.accent} strokeWidth={trend ? 1 : 2.5} fill="none" />
          {trend && <Path d={path(trend)} stroke={color ?? c.accent} strokeWidth={2.5} fill="none" />}
          {points.length < 40 && points.map((p, i) => (
            <Circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={2.5} fill={trend ? c.muted : color ?? c.accent} />
          ))}
        </Svg>
      )}
    </View>
  );
}

export function BarChart({ values, labels, height = 140, color, fmt = (n) => `${Math.round(n)}`, target }: {
  values: number[]; labels: string[]; height?: number; color?: string; fmt?: (n: number) => string; target?: number;
}) {
  const c = useColors();
  const { w, onLayout } = useWidth();
  const max = Math.max(...values, target ?? 0, 1);
  const n = values.length;
  const bw = n ? (w / n) * 0.62 : 0;
  const h = height - 32;
  return (
    <View onLayout={onLayout} style={{ height }}>
      {w > 0 && (
        <Svg width={w} height={height}>
          {target ? <Line x1={0} x2={w} y1={14 + h * (1 - target / max)} y2={14 + h * (1 - target / max)} stroke={c.muted} strokeDasharray="4 4" /> : null}
          {values.map((v, i) => {
            const bh = (v / max) * h;
            const x = (i + 0.5) * (w / n) - bw / 2;
            return (
              <G key={i}>
                <Rect x={x} y={14 + h - bh} width={bw} height={Math.max(bh, v > 0 ? 2 : 0)} rx={3} fill={color ?? c.accent} />
                {v > 0 && n <= 12 && <SvgText x={x + bw / 2} y={10 + h - bh} fill={c.muted} fontSize={9} textAnchor="middle">{fmt(v)}</SvgText>}
                <SvgText x={x + bw / 2} y={height - 4} fill={c.muted} fontSize={10} textAnchor="middle">{labels[i]}</SvgText>
              </G>
            );
          })}
        </Svg>
      )}
    </View>
  );
}

/** Bevel-style net energy bar: deficit (left, green) ... surplus (right, orange), with a marker. */
export function NetEnergyBar({ value, range = 750 }: { value: number; range?: number }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const h = 10, pad = 8;
  const x = w ? pad + ((Math.max(-range, Math.min(range, value)) + range) / (2 * range)) * (w - pad * 2) : 0;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: 40 }}>
      {w > 0 && (
        <Svg width={w} height={40}>
          <Defs>
            <LinearGradient id="ne" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#22C55E" />
              <Stop offset="0.5" stopColor={c.surface2} />
              <Stop offset="1" stopColor="#F97316" />
            </LinearGradient>
          </Defs>
          <Rect x={pad} y={6} width={w - pad * 2} height={h} rx={h / 2} fill="url(#ne)" />
          <Line x1={w / 2} x2={w / 2} y1={2} y2={20} stroke={c.muted} strokeWidth={1} />
          <Circle cx={x} cy={6 + h / 2} r={9} fill={c.text} stroke={c.bg} strokeWidth={3} />
          <SvgText x={pad} y={36} fill={c.muted} fontSize={10}>−{range}</SvgText>
          <SvgText x={w / 2} y={36} fill={c.muted} fontSize={10} textAnchor="middle">0</SvgText>
          <SvgText x={w - pad} y={36} fill={c.muted} fontSize={10} textAnchor="end">{range}</SvgText>
        </Svg>
      )}
    </View>
  );
}
