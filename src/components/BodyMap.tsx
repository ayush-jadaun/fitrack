import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import type { Group } from '@/features/workouts/muscles';
import { useColors } from './theme';

// Left half of the body (viewer's left), mirrored for the right. viewBox 200 × 400.
// A group can have several shapes (e.g. quad heads, ab segments).
const FRONT: [Group, string][] = [
  ['traps', 'M90,48 L74,60 L94,58 Z'],
  ['side_delts', 'M72,60 C58,60 50,70 52,88 L58,88 C58,76 62,66 74,62 Z'],
  ['front_delts', 'M74,62 C62,66 58,76 58,88 L66,90 C66,78 70,68 78,64 Z'],
  ['upper_chest', 'M98,62 L78,64 C72,68 69,74 69,80 L98,80 Z'],
  ['chest', 'M98,80 L69,80 C68,88 70,94 72,98 C82,103 92,103 98,99 Z'],
  ['brachialis', 'M53,98 C49,108 49,122 53,132 L55,130 C52,120 52,106 56,96 Z'],
  ['biceps', 'M57,94 C51,104 52,120 56,130 L63,130 C66,118 66,104 64,92 Z'],
  ['forearms', 'M52,138 C45,152 43,170 45,186 L55,186 C59,170 63,152 63,138 Z'],
  ['abs', 'M98,104 L87,104 C86,110 86,118 87,124 L98,124 Z'],
  ['abs', 'M98,127 L87,127 L87,146 L98,146 Z'],
  ['abs', 'M98,149 L87,149 L88,166 L98,166 Z'],
  ['abs', 'M98,169 L88,169 C88,176 91,182 98,186 Z'],
  ['obliques', 'M84,104 C75,112 73,140 77,166 L86,178 C83,152 83,126 85,104 Z'],
  ['hip_flexors', 'M86,181 C82,185 79,189 77,193 L86,203 L91,189 Z'],
  ['quads', 'M76,196 C68,218 69,250 75,274 L80,274 C78,250 79,222 84,204 Z'],
  ['quads', 'M85,206 C81,228 81,250 83,262 L89,262 C90,246 90,226 88,208 Z'],
  ['quads', 'M89,244 C93,254 93,268 88,278 L82,278 C84,266 86,254 89,244 Z'],
  ['adductors', 'M92,192 C95,210 96,230 93,246 L98,232 L98,190 Z'],
  ['calves', 'M75,294 C70,314 72,336 78,356 L81,356 C80,334 80,314 81,294 Z'],
  ['shins', 'M82,296 C80,320 82,348 85,370 L90,370 C90,348 90,322 88,296 Z'],
];
const BACK: [Group, string][] = [
  ['traps', 'M98,44 L72,61 L98,108 Z'],
  ['mid_back', 'M97,74 L84,70 C86,82 90,92 97,98 Z'],
  ['rear_delts', 'M72,61 C58,60 50,70 52,88 L62,88 C63,76 68,66 76,63 Z'],
  ['rotator_cuff', 'M80,70 C74,78 74,90 80,96 L84,92 C82,84 82,76 82,70 Z'],
  ['triceps', 'M56,92 C50,104 50,118 54,130 L60,130 C60,118 60,104 61,92 Z'],
  ['triceps', 'M61,92 C62,104 62,118 60,130 L64,128 C67,116 67,102 64,90 Z'],
  ['forearms', 'M52,138 C45,152 43,170 45,186 L55,186 C59,170 63,152 63,138 Z'],
  ['lats', 'M74,72 C68,94 72,124 87,146 L90,148 L90,112 C84,104 80,94 79,80 Z'],
  ['lower_back', 'M98,110 L91,110 C89,130 89,160 91,180 L98,180 Z'],
  ['glute_med', 'M76,176 C72,182 72,190 74,196 L86,184 L86,174 Z'],
  ['glutes', 'M98,184 C82,180 73,194 75,214 C83,228 96,226 98,220 Z'],
  ['hamstrings', 'M76,226 C72,246 74,262 78,280 L86,280 C85,260 85,242 86,228 Z'],
  ['hamstrings', 'M87,228 C87,244 87,262 88,280 L94,280 C97,260 97,240 96,230 Z'],
  ['calves', 'M76,292 C70,310 72,330 78,344 L85,344 C85,326 85,308 85,292 Z'],
  ['calves', 'M86,292 C86,308 87,328 88,346 L94,344 C96,330 94,308 90,292 Z'],
  ['soleus', 'M79,348 C79,356 81,364 84,370 L92,370 C94,362 94,354 93,349 Z'],
];

export const BACK_GROUPS = new Set(BACK.map(([g]) => g).filter((g) => !FRONT.some(([f]) => f === g)));

/** Front or back body. `fill(g)` colours each muscle; tapping one calls onPress. */
export function BodyMap({ side, fill, selected, onPress, height = 360 }: {
  side: 'front' | 'back'; fill: (g: Group) => string; selected?: Group | null; onPress?: (g: Group) => void; height?: number;
}) {
  const c = useColors();
  const muscles = side === 'front' ? FRONT : BACK;
  const half = (
    <>
      <Ellipse cx={49} cy={197} rx={6} ry={10} fill={c.line} />
      <Circle cx={84} cy={286} r={7} fill={c.line} />
      <Ellipse cx={86} cy={380} rx={8} ry={5} fill={c.line} />
      {muscles.map(([g, d], i) => (
        <Path key={i} d={d} fill={fill(g)} stroke={selected === g ? c.text : c.bg} strokeWidth={selected === g ? 2 : 1}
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
