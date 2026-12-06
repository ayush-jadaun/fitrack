import Svg, { Circle, Defs, Line, Pattern, Path, Rect } from 'react-native-svg';

/**
 * Strava-style route drawing from the recorded GPS path, as pure SVG: works offline,
 * no map API. Equirectangular projection is accurate enough at run scale.
 */
export function RouteTrace({ route, width, height, color, glow = true, grid, gridColor = '#ffffff14', pad = 16 }: {
  route: [number, number][]; width: number; height: number; color: string; glow?: boolean; grid?: boolean; gridColor?: string; pad?: number;
}) {
  if (route.length < 2) return null;
  const lat0 = route.reduce((s, p) => s + p[1], 0) / route.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = route.map((p) => p[0] * k), ys = route.map((p) => -p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(maxX - minX, maxY - minY, 1e-9);
  const scale = Math.min((width - pad * 2) / (maxX - minX || span), (height - pad * 2) / (maxY - minY || span));
  const ox = (width - (maxX - minX) * scale) / 2, oy = (height - (maxY - minY) * scale) / 2;
  const P = xs.map((x, i) => [ox + (x - minX) * scale, oy + (ys[i] - minY) * scale]);
  // thin out very dense traces for render speed; keep shape
  const step = Math.max(1, Math.floor(P.length / 1500));
  const pts = P.filter((_, i) => i % step === 0 || i === P.length - 1);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [sx, sy] = pts[0], [ex, ey] = pts[pts.length - 1];
  return (
    <Svg width={width} height={height}>
      {grid && (
        <>
          <Defs>
            <Pattern id="g" width={24} height={24} patternUnits="userSpaceOnUse">
              <Line x1={0} y1={0} x2={24} y2={0} stroke={gridColor} strokeWidth={1} />
              <Line x1={0} y1={0} x2={0} y2={24} stroke={gridColor} strokeWidth={1} />
            </Pattern>
          </Defs>
          <Rect width={width} height={height} fill="url(#g)" />
        </>
      )}
      {glow && <Path d={d} stroke={color} strokeOpacity={0.25} strokeWidth={10} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
      <Path d={d} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={sx} cy={sy} r={5} fill="#4ADE80" stroke="#fff" strokeWidth={2} />
      <Circle cx={ex} cy={ey} r={5} fill="#FF5A5F" stroke="#fff" strokeWidth={2} />
    </Svg>
  );
}
