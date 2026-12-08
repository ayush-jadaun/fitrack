import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { Group } from '@/features/workouts/muscles';
import { useColors } from './theme';

// Left half of the body (viewer's left), mirrored for the right. viewBox 200 × 400.
const FRONT: [Group, string][] = [
  ['traps', 'M90,50 L72,61 L92,60 Z'],
  ['shoulders', 'M70,61 C56,61 50,73 52,89 L64,87 C66,75 70,67 76,63 Z'],
  ['chest', 'M98,64 L77,64 C68,70 66,84 70,96 C80,102 92,102 98,98 Z'],
  ['biceps', 'M52,93 C48,105 48,120 52,132 L62,132 C66,120 66,105 63,91 Z'],
  ['forearms', 'M50,138 C44,152 42,170 44,186 L54,186 C58,170 62,152 62,138 Z'],
  ['abs', 'M98,104 L85,104 C83,130 83,156 87,178 L98,182 Z'],
  ['obliques', 'M82,106 C74,114 72,140 76,168 L84,176 C80,150 80,126 83,106 Z'],
  ['quads', 'M76,188 C68,212 70,250 76,276 L91,276 C93,250 92,220 89,192 Z'],
  ['adductors', 'M90,192 C93,215 94,240 93,258 L98,238 L98,190 Z'],
  ['calves', 'M74,294 C70,316 72,340 78,360 L81,360 C80,336 80,314 80,294 Z'],
  ['shins', 'M81,294 C79,320 81,350 84,370 L90,370 C90,350 90,320 88,294 Z'],
];
const BACK: [Group, string][] = [
  ['traps', 'M98,46 L72,61 L98,84 Z'],
  ['rear_delts', 'M70,61 C56,61 50,73 52,89 L64,87 C66,75 70,67 76,63 Z'],
  ['triceps', 'M52,93 C48,105 48,120 52,132 L62,132 C66,120 66,105 63,91 Z'],
  ['forearms', 'M50,138 C44,152 42,170 44,186 L54,186 C58,170 62,152 62,138 Z'],
  ['mid_back', 'M98,86 L76,66 C78,84 86,102 98,114 Z'],
  ['lats', 'M74,68 C67,92 71,124 87,146 L98,150 L98,116 C86,104 78,86 74,68 Z'],
  ['lower_back', 'M98,152 L87,148 C86,160 87,172 89,180 L98,180 Z'],
  ['glutes', 'M98,182 C80,180 72,192 74,214 C82,226 96,224 98,218 Z'],
  ['hamstrings', 'M76,224 C72,246 74,262 78,278 L94,278 C96,260 96,240 96,228 Z'],
  ['calves', 'M76,292 C70,312 72,336 80,354 L92,354 C94,334 92,310 88,292 Z'],
];

/** Front or back body. `fill(g)` colours each muscle; tapping one calls onPress. */
export function BodyMap({ side, fill, selected, onPress, height = 360 }: {
  side: 'front' | 'back'; fill: (g: Group) => string; selected?: Group | null; onPress?: (g: Group) => void; height?: number;
}) {
  const c = useColors();
  const muscles = side === 'front' ? FRONT : BACK;
  const half = (
    <>
      <Ellipse cx={48} cy={197} rx={6} ry={10} fill={c.line} />
      <Circle cx={84} cy={285} r={7} fill={c.line} />
      <Ellipse cx={86} cy={380} rx={8} ry={5} fill={c.line} />
      {muscles.map(([g, d]) => (
        <Path key={g} d={d} fill={fill(g)} stroke={selected === g ? c.text : c.bg} strokeWidth={selected === g ? 2 : 1}
          onPress={onPress ? () => onPress(g) : undefined} />
      ))}
    </>
  );
  return (
    <Svg width={height / 2} height={height} viewBox="0 0 200 400">
      <Circle cx={100} cy={28} r={17} fill={c.line} />
      <Rect x={92} y={42} width={16} height={10} fill={c.line} />
      {half}
      <G transform="translate(200,0) scale(-1,1)">{half}</G>
    </Svg>
  );
}
